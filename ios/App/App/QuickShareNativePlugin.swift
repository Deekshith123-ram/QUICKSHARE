import Foundation
import Capacitor
import CoreBluetooth
import UserNotifications

@objc(QuickShareNativePlugin)
public class QuickShareNativePlugin: CAPPlugin, CAPBridgedPlugin, CBCentralManagerDelegate, CBPeripheralManagerDelegate {
    public let identifier = "QuickShareNativePlugin"
    public let jsName = "QuickShareNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getRuntimeInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getBluetoothState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestNativePermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setDiscoverable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startBleScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopBleScan", returnType: CAPPluginReturnPromise),
    ]

    private static let serviceUUID = CBUUID(string: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d")
    private static let infoCharUUID = CBUUID(string: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e")
    private static let handshakeCharUUID = CBUUID(string: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6f")

    private var centralManager: CBCentralManager?
    private var peripheralManager: CBPeripheralManager?
    private var infoCharacteristic: CBMutableCharacteristic?

    private var isDiscoverable = false
    private var wantScanning = false
    private var advertisedDeviceName = "iPhone"
    private var advertisedPairingCode = ""

    private func ensureManagers() {
        if centralManager == nil {
            centralManager = CBCentralManager(delegate: self, queue: .main, options: [CBCentralManagerOptionShowPowerAlertKey: false])
        }
        if peripheralManager == nil {
            peripheralManager = CBPeripheralManager(delegate: self, queue: .main, options: [CBPeripheralManagerOptionShowPowerAlertKey: false])
        }
    }

    @objc func getRuntimeInfo(_ call: CAPPluginCall) {
        let info = Bundle.main.infoDictionary
        let versionName = info?["CFBundleShortVersionString"] as? String ?? "2.1.0"
        let buildNumber = info?["CFBundleVersion"] as? String ?? "210"
        call.resolve([
            "runtime": "capacitor-ios",
            "platform": "iPhone",
            "appId": Bundle.main.bundleIdentifier ?? "app.quickshare.mobile",
            "versionName": versionName,
            "versionCode": buildNumber,
            "supportsBleScanning": true,
            "supportsBleAdvertising": true,
            "supportsForegroundService": false
        ])
    }

    @objc func getBluetoothState(_ call: CAPPluginCall) {
        ensureManagers()
        let auth = CBManager.authorization
        if auth == .denied || auth == .restricted {
            call.resolve(["state": "permission-denied"])
            return
        }
        guard let central = centralManager else {
            call.resolve(["state": "unsupported"])
            return
        }
        switch central.state {
        case .poweredOn:
            call.resolve(["state": "available"])
        case .unsupported:
            call.resolve(["state": "unsupported"])
        case .unauthorized:
            call.resolve(["state": "permission-denied"])
        case .poweredOff, .resetting, .unknown:
            call.resolve(["state": "disabled"])
        @unknown default:
            call.resolve(["state": "disabled"])
        }
    }

    @objc func requestNativePermissions(_ call: CAPPluginCall) {
        ensureManagers()
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            let auth = CBManager.authorization
            let btGranted = (auth == .allowedAlways || auth == .notDetermined)
            DispatchQueue.main.async {
                call.resolve([
                    "bluetoothGranted": btGranted,
                    "notificationsGranted": granted
                ])
            }
        }
    }

    @objc func setDiscoverable(_ call: CAPPluginCall) {
        ensureManagers()
        let enabled = call.getBool("enabled") ?? false
        advertisedDeviceName = call.getString("deviceName") ?? "iPhone"
        advertisedPairingCode = call.getString("pairingCode") ?? ""
        isDiscoverable = enabled

        if enabled, peripheralManager?.state == .poweredOn {
            startAdvertising()
        } else if !enabled {
            peripheralManager?.stopAdvertising()
        }
        call.resolve()
    }

    @objc func startBleScan(_ call: CAPPluginCall) {
        ensureManagers()
        wantScanning = true
        if centralManager?.state == .poweredOn {
            centralManager?.scanForPeripherals(
                withServices: [Self.serviceUUID],
                options: [CBCentralManagerScanOptionAllowDuplicatesKey: false]
            )
        }
        call.resolve()
    }

    @objc func stopBleScan(_ call: CAPPluginCall) {
        wantScanning = false
        centralManager?.stopScan()
        call.resolve()
    }

    private func startAdvertising() {
        guard let peripheral = peripheralManager, peripheral.state == .poweredOn else { return }
        let payload: [String: Any] = [
            "deviceName": advertisedDeviceName,
            "platform": "iPhone",
            "pairingCode": advertisedPairingCode
        ]
        let jsonData = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data()

        let infoChar = CBMutableCharacteristic(
            type: Self.infoCharUUID,
            properties: [.read],
            value: jsonData,
            permissions: [.readable]
        )
        let handshakeChar = CBMutableCharacteristic(
            type: Self.handshakeCharUUID,
            properties: [.write],
            value: nil,
            permissions: [.writeable]
        )
        self.infoCharacteristic = infoChar

        let service = CBMutableService(type: Self.serviceUUID, primary: true)
        service.characteristics = [infoChar, handshakeChar]

        peripheral.stopAdvertising()
        peripheral.removeAllServices()
        peripheral.add(service)
        peripheral.startAdvertising([
            CBAdvertisementDataServiceUUIDsKey: [Self.serviceUUID],
            CBAdvertisementDataLocalNameKey: advertisedDeviceName
        ])
    }

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state == .poweredOn && wantScanning {
            central.scanForPeripherals(
                withServices: [Self.serviceUUID],
                options: [CBCentralManagerScanOptionAllowDuplicatesKey: false]
            )
        }
    }

    public func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        if peripheral.state == .poweredOn && isDiscoverable {
            startAdvertising()
        }
    }

    public func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        let localName = (advertisementData[CBAdvertisementDataLocalNameKey] as? String)
            ?? peripheral.name
            ?? "QuickShare iOS Device"
        notifyListeners("blePeerDiscovered", data: [
            "deviceId": peripheral.identifier.uuidString,
            "deviceName": localName,
            "rssi": RSSI.intValue
        ])
    }
}
