package com.quickshare.android

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.IBinder
import android.os.ParcelUuid
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.UUID

object QuickShareIds {
    val SERVICE_UUID: UUID = UUID.fromString("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d")
    val INFO_CHAR_UUID: UUID = UUID.fromString("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e")
    val HANDSHAKE_CHAR_UUID: UUID = UUID.fromString("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6f")
}

data class DiscoveredQuickSharePeer(
    val address: String,
    val name: String,
    val platform: String,
    val rssi: Int,
    val pairingCode: String?
)

/**
 * Native Android BLE discovery & advertising manager for QuickShare.
 * Uses BLE strictly for QuickShare service discovery and handshake,
 * handing off file payloads to Wi-Fi Direct / LAN TCP / WebRTC DataChannel.
 */
class QuickShareBleManager(
    private val context: Context,
    private val onPeerDiscovered: (DiscoveredQuickSharePeer) -> Unit,
    private val onError: (String) -> Unit
) {
    private val bluetoothManager =
        context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
    private val adapter: BluetoothAdapter? = bluetoothManager.adapter
    private var gattServer: BluetoothGattServer? = null
    private var isScanning = false
    private var isAdvertising = false

    fun requiredPermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            arrayOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_ADVERTISE,
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.NEARBY_WIFI_DEVICES,
                Manifest.permission.POST_NOTIFICATIONS
            )
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_ADVERTISE,
                Manifest.permission.BLUETOOTH_CONNECT
            )
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }
    }

    fun hasRequiredPermissions(): Boolean {
        return requiredPermissions().all { perm ->
            ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED
        }
    }

    fun isBluetoothEnabled(): Boolean = adapter?.isEnabled == true

    private val scanCallback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) {
            val device = result.device ?: return
            val name = try {
                device.name ?: "QuickShare Device"
            } catch (_: SecurityException) {
                "QuickShare Device"
            }
            onPeerDiscovered(
                DiscoveredQuickSharePeer(
                    address = device.address,
                    name = name,
                    platform = "Unknown",
                    rssi = result.rssi,
                    pairingCode = null
                )
            )
        }

        override fun onScanFailed(errorCode: Int) {
            onError("BLE scan failed with code $errorCode")
        }
    }

    fun startScanning() {
        if (!isBluetoothEnabled()) {
            onError("Bluetooth is turned off.")
            return
        }
        if (!hasRequiredPermissions()) {
            onError("Bluetooth discovery permissions were not granted.")
            return
        }
        val scanner = adapter?.bluetoothLeScanner ?: return
        val filter = ScanFilter.Builder()
            .setServiceUuid(ParcelUuid(QuickShareIds.SERVICE_UUID))
            .build()
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()

        try {
            scanner.startScan(listOf(filter), settings, scanCallback)
            isScanning = true
        } catch (se: SecurityException) {
            onError("Missing Bluetooth scan permission: ${se.message}")
        }
    }

    fun stopScanning() {
        if (!isScanning) return
        try {
            adapter?.bluetoothLeScanner?.stopScan(scanCallback)
        } catch (_: SecurityException) {
        } finally {
            isScanning = false
        }
    }

    fun startAdvertising(deviceId: String, deviceName: String, pairingCode: String, tcpPort: Int) {
        if (!isBluetoothEnabled() || !hasRequiredPermissions()) return
        val advertiser = adapter?.bluetoothLeAdvertiser ?: run {
            onError("This Android device does not support BLE peripheral advertising.")
            return
        }

        val infoJson = JSONObject().apply {
            put("deviceId", deviceId)
            put("deviceName", deviceName)
            put("platform", "Android")
            put("pairingCode", pairingCode)
            put("tcpPort", tcpPort)
        }.toString().toByteArray(Charsets.UTF_8)

        try {
            gattServer = bluetoothManager.openGattServer(context, object : BluetoothGattServerCallback() {
                override fun onCharacteristicReadRequest(
                    device: BluetoothDevice,
                    requestId: Int,
                    offset: Int,
                    characteristic: BluetoothGattCharacteristic
                ) {
                    if (characteristic.uuid == QuickShareIds.INFO_CHAR_UUID) {
                        val slice = if (offset < infoJson.size) {
                            infoJson.copyOfRange(offset, infoJson.size)
                        } else {
                            ByteArray(0)
                        }
                        gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, slice)
                    } else {
                        gattServer?.sendResponse(device, requestId, BluetoothGatt.GATT_FAILURE, offset, null)
                    }
                }
            })

            val service = BluetoothGattService(
                QuickShareIds.SERVICE_UUID,
                BluetoothGattService.SERVICE_TYPE_PRIMARY
            )
            val infoChar = BluetoothGattCharacteristic(
                QuickShareIds.INFO_CHAR_UUID,
                BluetoothGattCharacteristic.PROPERTY_READ,
                BluetoothGattCharacteristic.PERMISSION_READ
            )
            val handshakeChar = BluetoothGattCharacteristic(
                QuickShareIds.HANDSHAKE_CHAR_UUID,
                BluetoothGattCharacteristic.PROPERTY_WRITE,
                BluetoothGattCharacteristic.PERMISSION_WRITE
            )
            service.addCharacteristic(infoChar)
            service.addCharacteristic(handshakeChar)
            gattServer?.addService(service)

            val settings = AdvertiseSettings.Builder()
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                .setConnectable(true)
                .build()
            val data = AdvertiseData.Builder()
                .setIncludeDeviceName(true)
                .addServiceUuid(ParcelUuid(QuickShareIds.SERVICE_UUID))
                .build()

            advertiser.startAdvertising(settings, data, object : AdvertiseCallback() {
                override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
                    isAdvertising = true
                }

                override fun onStartFailure(errorCode: Int) {
                    onError("BLE advertising failed with code $errorCode")
                }
            })
        } catch (se: SecurityException) {
            onError("Missing Bluetooth advertise permission: ${se.message}")
        }
    }

    fun stopAdvertising() {
        try {
            if (isAdvertising) {
                adapter?.bluetoothLeAdvertiser?.stopAdvertising(object : AdvertiseCallback() {})
            }
            gattServer?.close()
        } catch (_: SecurityException) {
        } finally {
            gattServer = null
            isAdvertising = false
        }
    }
}

/**
 * Android Foreground Service for reliable ongoing transfers with native progress notifications.
 */
class QuickShareTransferService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val channelId = "quickshare_transfers"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "QuickShare Transfers",
                NotificationManager.IMPORTANCE_LOW
            )
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(channel)
        }

        val fileName = intent?.getStringExtra("fileName") ?: "Preparing files..."
        val progress = intent?.getIntExtra("progress", 0) ?: 0

        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("QuickShare Transfer")
            .setContentText(fileName)
            .setProgress(100, progress, progress == 0)
            .setOngoing(true)
            .build()

        startForeground(1042, notification)
        return START_NOT_STICKY
    }
}
