import Foundation
import CoreBluetooth
import MultipeerConnectivity
import UserNotifications

/*
 Required Info.plist keys for iOS:
 - NSBluetoothAlwaysUsageDescription: "QuickShare uses Bluetooth Low Energy to discover nearby devices."
 - NSLocalNetworkUsageDescription: "QuickShare uses your local network to transfer files directly without cloud storage."
 - NSBonjourServices: ["_quickshare._tcp", "_quickshare._udp"]
*/

enum QuickShareUUIDs {
    static let service = CBUUID(string: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d")
    static let infoCharacteristic = CBUUID(string: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e")
    static let handshakeCharacteristic = CBUUID(string: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6f")
}

struct QuickShareDiscoveredPeer {
    let identifier: UUID
    let name: String
    let rssi: Int
    let pairingCode: String?
}

/// Native iOS CoreBluetooth + MultipeerConnectivity manager.
/// CoreBluetooth handles BLE discovery & pairing; MultipeerConnectivity / LAN handles high-speed file transfer
/// within Apple's iOS background execution constraints.
final class QuickShareIOSManager: NSObject, CBCentralManagerDelegate, CBPeripheralManagerDelegate {
    private var centralManager: CBCentralManager!
    private var peripheralManager: CBPeripheralManager!
    private var infoCharacteristic: CBMutableCharacteristic?

    private var deviceId: String
    private var deviceName: String
    private var pairingCode: String
    private var isDiscoverable: Bool = false

    var onBluetoothStateChanged: ((CBManagerState) -> Void)?
    var onPeerDiscovered: ((QuickShareDiscoveredPeer) -> Void)?

    init(deviceId: String, deviceName: String, pairingCode: String) {
        self.deviceId = deviceId
        self.deviceName = deviceName
        self.pairingCode = pairingCode
        super.init()
        self.centralManager = CBCentralManager(delegate: self, queue: .main)
        self.peripheralManager = CBPeripheralManager(delegate: self, queue: .main)
    }

    func setDiscoverable(_ enabled: Bool, deviceName: String, pairingCode: String) {
        self.isDiscoverable = enabled
        self.deviceName = deviceName
        self.pairingCode = pairingCode

        if enabled && peripheralManager.state == .poweredOn {
            startAdvertising()
        } else {
            peripheralManager.stopAdvertising()
        }
    }

    func startScanning() {
        guard centralManager.state == .poweredOn else { return }
        centralManager.scanForPeripherals(
            withServices: [QuickShareUUIDs.service],
            options: [CBCentralManagerScanOptionAllowDuplicatesKey: false]
        )
    }

    func stopScanning() {
        centralManager.stopScan()
    }

    private func startAdvertising() {
        let payload: [String: Any] = [
            "deviceId": deviceId,
            "deviceName": deviceName,
            "platform": "iPhone",
            "pairingCode": pairingCode
        ]
        let jsonData = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data()

        let infoChar = CBMutableCharacteristic(
            type: QuickShareUUIDs.infoCharacteristic,
            properties: [.read],
            value: jsonData,
            permissions: [.readable]
        )
        let handshakeChar = CBMutableCharacteristic(
            type: QuickShareUUIDs.handshakeCharacteristic,
            properties: [.write],
            value: nil,
            permissions: [.writeable]
        )
        self.infoCharacteristic = infoChar

        let service = CBMutableService(type: QuickShareUUIDs.service, primary: true)
        service.characteristics = [infoChar, handshakeChar]
        peripheralManager.removeAllServices()
        peripheralManager.add(service)
        peripheralManager.startAdvertising([
            CBAdvertisementDataServiceUUIDsKey: [QuickShareUUIDs.service],
            CBAdvertisementDataLocalNameKey: deviceName
        ])
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        onBluetoothStateChanged?(central.state)
        if central.state == .poweredOn && isDiscoverable {
            startScanning()
        }
    }

    func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        let advertisedName = (advertisementData[CBAdvertisementDataLocalNameKey] as? String)
            ?? peripheral.name
            ?? "QuickShare Device"
        onPeerDiscovered?(
            QuickShareDiscoveredPeer(
                identifier: peripheral.identifier,
                name: advertisedName,
                rssi: RSSI.intValue,
                pairingCode: nil
            )
        )
    }

    func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        if peripheral.state == .poweredOn && isDiscoverable {
            startAdvertising()
        }
    }

    static func sendLocalNotification(title: String, body: String) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let request = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request)
    }
}
