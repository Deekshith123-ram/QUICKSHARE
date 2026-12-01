package app.quickshare.mobile;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattServer;
import android.bluetooth.BluetoothGattServerCallback;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.ParcelUuid;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.UUID;

@CapacitorPlugin(
        name = "QuickShareNative",
        permissions = {
                @Permission(
                        alias = "bluetoothLegacy",
                        strings = {
                                Manifest.permission.BLUETOOTH,
                                Manifest.permission.BLUETOOTH_ADMIN,
                                Manifest.permission.ACCESS_FINE_LOCATION
                        }
                ),
                @Permission(
                        alias = "bluetoothModern",
                        strings = {
                                Manifest.permission.BLUETOOTH_SCAN,
                                Manifest.permission.BLUETOOTH_ADVERTISE,
                                Manifest.permission.BLUETOOTH_CONNECT
                        }
                ),
                @Permission(
                        alias = "notifications",
                        strings = {
                                Manifest.permission.POST_NOTIFICATIONS
                        }
                )
        }
)
public class QuickShareNativePlugin extends Plugin {
    private static final UUID SERVICE_UUID = UUID.fromString("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d");
    private static final UUID INFO_CHAR_UUID = UUID.fromString("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e");
    private static final UUID HANDSHAKE_CHAR_UUID = UUID.fromString("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6f");

    private BluetoothGattServer gattServer;
    private AdvertiseCallback advertiseCallback;
    private ScanCallback scanCallback;
    private boolean isScanning = false;
    private boolean isAdvertising = false;

    private String advertisedDeviceName = "Android Device";
    private String advertisedPairingCode = "";

    private BluetoothAdapter getBluetoothAdapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager != null ? manager.getAdapter() : null;
    }

    private boolean hasBluetoothPermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
                    && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
                    && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_ADVERTISE) == PackageManager.PERMISSION_GRANTED;
        }
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void getRuntimeInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("runtime", "capacitor-android");
        ret.put("platform", "Android");
        ret.put("appId", getContext().getPackageName());
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("supportsBleScanning", getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE));
        ret.put("supportsBleAdvertising", getBluetoothAdapter() != null && getBluetoothAdapter().isMultipleAdvertisementSupported());
        ret.put("supportsForegroundService", true);

        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            ret.put("versionName", info.versionName != null ? info.versionName : "2.1.0");
            ret.put("versionCode", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode);
        } catch (PackageManager.NameNotFoundException e) {
            ret.put("versionName", "2.1.0");
            ret.put("versionCode", 210);
        }

        call.resolve(ret);
    }

    @PluginMethod
    public void getBluetoothState(PluginCall call) {
        JSObject ret = new JSObject();
        if (!getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)) {
            ret.put("state", "unsupported");
            call.resolve(ret);
            return;
        }

        BluetoothAdapter adapter = getBluetoothAdapter();
        if (adapter == null) {
            ret.put("state", "unsupported");
            call.resolve(ret);
            return;
        }

        if (!hasBluetoothPermissions()) {
            ret.put("state", "permission-denied");
            call.resolve(ret);
            return;
        }

        ret.put("state", adapter.isEnabled() ? "available" : "disabled");
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNativePermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (getPermissionState("bluetoothModern") != PermissionState.GRANTED ||
                    getPermissionState("notifications") != PermissionState.GRANTED) {
                requestPermissionForAliases(new String[]{"bluetoothModern", "notifications"}, call, "permissionsCallback");
                return;
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (getPermissionState("bluetoothModern") != PermissionState.GRANTED) {
                requestPermissionForAlias("bluetoothModern", call, "permissionsCallback");
                return;
            }
        } else if (getPermissionState("bluetoothLegacy") != PermissionState.GRANTED) {
            requestPermissionForAlias("bluetoothLegacy", call, "permissionsCallback");
            return;
        }

        JSObject ret = new JSObject();
        ret.put("bluetoothGranted", hasBluetoothPermissions());
        ret.put("notificationsGranted", Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED);
        call.resolve(ret);
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("bluetoothGranted", hasBluetoothPermissions());
        ret.put("notificationsGranted", Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void setDiscoverable(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        String deviceName = call.getString("deviceName", "Android Device");
        String pairingCode = call.getString("pairingCode", "");

        this.advertisedDeviceName = deviceName;
        this.advertisedPairingCode = pairingCode;

        if (!enabled) {
            stopAdvertisingInternal();
            call.resolve();
            return;
        }

        if (!hasBluetoothPermissions()) {
            call.reject("Bluetooth permissions not granted");
            return;
        }

        BluetoothAdapter adapter = getBluetoothAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Bluetooth adapter is disabled");
            return;
        }

        startGattAndAdvertising(adapter);
        call.resolve();
    }

    @SuppressLint("MissingPermission")
    private void startGattAndAdvertising(BluetoothAdapter adapter) {
        stopAdvertisingInternal();

        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        if (manager == null) return;

        gattServer = manager.openGattServer(getContext(), new BluetoothGattServerCallback() {
            @Override
            public void onCharacteristicReadRequest(BluetoothDevice device, int requestId, int offset, BluetoothGattCharacteristic characteristic) {
                if (INFO_CHAR_UUID.equals(characteristic.getUuid())) {
                    JSONObject json = new JSONObject();
                    try {
                        json.put("deviceName", advertisedDeviceName);
                        json.put("platform", "Android");
                        json.put("pairingCode", advertisedPairingCode);
                    } catch (JSONException ignored) {}
                    byte[] fullBytes = json.toString().getBytes(StandardCharsets.UTF_8);
                    byte[] slice = offset >= fullBytes.length
                            ? new byte[0]
                            : java.util.Arrays.copyOfRange(fullBytes, offset, fullBytes.length);
                    gattServer.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, slice);
                } else {
                    gattServer.sendResponse(device, requestId, BluetoothGatt.GATT_FAILURE, offset, null);
                }
            }

            @Override
            public void onCharacteristicWriteRequest(BluetoothDevice device, int requestId, BluetoothGattCharacteristic characteristic, boolean preparedWrite, boolean responseNeeded, int offset, byte[] value) {
                if (responseNeeded) {
                    gattServer.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, value);
                }
            }
        });

        if (gattServer != null) {
            BluetoothGattService service = new BluetoothGattService(SERVICE_UUID, BluetoothGattService.SERVICE_TYPE_PRIMARY);
            BluetoothGattCharacteristic infoChar = new BluetoothGattCharacteristic(
                    INFO_CHAR_UUID,
                    BluetoothGattCharacteristic.PROPERTY_READ,
                    BluetoothGattCharacteristic.PERMISSION_READ
            );
            BluetoothGattCharacteristic handshakeChar = new BluetoothGattCharacteristic(
                    HANDSHAKE_CHAR_UUID,
                    BluetoothGattCharacteristic.PROPERTY_WRITE,
                    BluetoothGattCharacteristic.PERMISSION_WRITE
            );
            service.addCharacteristic(infoChar);
            service.addCharacteristic(handshakeChar);
            gattServer.addService(service);
        }

        BluetoothLeAdvertiser advertiser = adapter.getBluetoothLeAdvertiser();
        if (advertiser == null) return;

        AdvertiseSettings settings = new AdvertiseSettings.Builder()
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED)
                .setConnectable(true)
                .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
                .build();

        AdvertiseData data = new AdvertiseData.Builder()
                .setIncludeDeviceName(false)
                .addServiceUuid(new ParcelUuid(SERVICE_UUID))
                .build();

        advertiseCallback = new AdvertiseCallback() {
            @Override
            public void onStartSuccess(AdvertiseSettings settingsInEffect) {
                isAdvertising = true;
            }

            @Override
            public void onStartFailure(int errorCode) {
                isAdvertising = false;
            }
        };

        advertiser.startAdvertising(settings, data, advertiseCallback);
    }

    @SuppressLint("MissingPermission")
    private void stopAdvertisingInternal() {
        BluetoothAdapter adapter = getBluetoothAdapter();
        if (adapter != null && advertiseCallback != null && isAdvertising) {
            BluetoothLeAdvertiser advertiser = adapter.getBluetoothLeAdvertiser();
            if (advertiser != null) {
                try {
                    advertiser.stopAdvertising(advertiseCallback);
                } catch (Exception ignored) {}
            }
        }
        isAdvertising = false;
        advertiseCallback = null;

        if (gattServer != null) {
            try {
                gattServer.close();
            } catch (Exception ignored) {}
            gattServer = null;
        }
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void startBleScan(PluginCall call) {
        if (!hasBluetoothPermissions()) {
            call.reject("Bluetooth permissions not granted");
            return;
        }
        BluetoothAdapter adapter = getBluetoothAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Bluetooth is turned off");
            return;
        }
        BluetoothLeScanner scanner = adapter.getBluetoothLeScanner();
        if (scanner == null) {
            call.reject("BLE scanner unavailable");
            return;
        }

        stopBleScanInternal();

        ScanFilter filter = new ScanFilter.Builder()
                .setServiceUuid(new ParcelUuid(SERVICE_UUID))
                .build();
        ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build();

        scanCallback = new ScanCallback() {
            @Override
            public void onScanResult(int callbackType, ScanResult result) {
                BluetoothDevice device = result.getDevice();
                if (device == null) return;
                JSObject payload = new JSObject();
                payload.put("deviceId", device.getAddress());
                payload.put("deviceName", device.getName() != null ? device.getName() : "QuickShare BLE Device");
                payload.put("rssi", result.getRssi());
                notifyListeners("blePeerDiscovered", payload);
            }
        };

        scanner.startScan(Collections.singletonList(filter), settings, scanCallback);
        isScanning = true;
        call.resolve();
    }

    @PluginMethod
    public void stopBleScan(PluginCall call) {
        stopBleScanInternal();
        call.resolve();
    }

    @SuppressLint("MissingPermission")
    private void stopBleScanInternal() {
        BluetoothAdapter adapter = getBluetoothAdapter();
        if (adapter != null && scanCallback != null && isScanning) {
            BluetoothLeScanner scanner = adapter.getBluetoothLeScanner();
            if (scanner != null) {
                try {
                    scanner.stopScan(scanCallback);
                } catch (Exception ignored) {}
            }
        }
        isScanning = false;
        scanCallback = null;
    }

    @PluginMethod
    public void startForegroundTransferService(PluginCall call) {
        String title = call.getString("title", "QuickShare Transfer Active");
        String body = call.getString("body", "Receiving files over local connection");

        Intent intent = new Intent(getContext(), QuickShareTransferService.class);
        intent.setAction(QuickShareTransferService.ACTION_START_OR_UPDATE);
        intent.putExtra(QuickShareTransferService.EXTRA_TITLE, title);
        intent.putExtra(QuickShareTransferService.EXTRA_BODY, body);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(intent);
        } else {
            getContext().startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void stopForegroundTransferService(PluginCall call) {
        Intent intent = new Intent(getContext(), QuickShareTransferService.class);
        intent.setAction(QuickShareTransferService.ACTION_STOP);
        getContext().startService(intent);
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        stopBleScanInternal();
        stopAdvertisingInternal();
        super.handleOnDestroy();
    }
}
