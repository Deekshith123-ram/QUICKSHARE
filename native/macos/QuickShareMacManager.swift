import Foundation
import CoreBluetooth
import Network
import UserNotifications

enum QuickShareMacUUIDs {
    static let service = CBUUID(string: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d")
    static let infoCharacteristic = CBUUID(string: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e")
    static let handshakeCharacteristic = CBUUID(string: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6f")
}

/// Native macOS CoreBluetooth + Network.framework Bonjour (_quickshare._tcp) manager.
final class QuickShareMacManager: NSObject, CBCentralManagerDelegate, CBPeripheralManagerDelegate {
    private var centralManager: CBCentralManager!
    private var peripheralManager: CBPeripheralManager!
    private var bonjourBrowser: NWBrowser?
    private var listener: NWListener?

    private let deviceId: String
    private var deviceName: String
    private var pairingCode: String
    private var discoverable = false

    var onPeerDiscovered: ((String, String, Int?) -> Void)?

    init(deviceId: String, deviceName: String, pairingCode: String) {
        self.deviceId = deviceId
        self.deviceName = deviceName
        self.pairingCode = pairingCode
        super.init()
        centralManager = CBCentralManager(delegate: self, queue: .main)
        peripheralManager = CBPeripheralManager(delegate: self, queue: .main)
    }

    func setDiscoverable(_ enabled: Bool, deviceName: String, pairingCode: String) {
        self.discoverable = enabled
        self.deviceName = deviceName
        self.pairingCode = pairingCode

        if enabled {
            startBonjourAdvertising()
            if peripheralManager.state == .poweredOn {
                startBleAdvertising()
            }
        } else {
            listener?.cancel()
            listener = nil
            peripheralManager.stopAdvertising()
        }
    }

    func startDiscovery() {
        if centralManager.state == .poweredOn {
            centralManager.scanForPeripherals(withServices: [QuickShareMacUUIDs.service], options: nil)
        }
        let params = NWParameters.tcp
        params.includePeerToPeer = true
        let browser = NWBrowser(for: .bonjour(type: "_quickshare._tcp", domain: nil), using: params)
        browser.browseResultsChangedHandler = { [weak self] results, _ in
            for result in results {
                if case let .service(name, _, _, _) = result.endpoint {
                    self?.onPeerDiscovered?(name, name, nil)
                }
            }
        }
        browser.start(queue: .main)
        bonjourBrowser = browser
    }

    private func startBonjourAdvertising() {
        let params = NWParameters.tcp
        params.includePeerToPeer = true
        if let newListener = try? NWListener(using: params) {
            newListener.service = NWListener.Service(name: deviceName, type: "_quickshare._tcp")
            newListener.start(queue: .main)
            listener = newListener
        }
    }

    private func startBleAdvertising() {
        let payload: [String: Any] = [
            "deviceId": deviceId,
            "deviceName": deviceName,
            "platform": "Mac",
            "pairingCode": pairingCode
        ]
        let jsonData = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data()
        let infoChar = CBMutableCharacteristic(
            type: QuickShareMacUUIDs.infoCharacteristic,
            properties: [.read],
            value: jsonData,
            permissions: [.readable]
        )
        let service = CBMutableService(type: QuickShareMacUUIDs.service, primary: true)
        service.characteristics = [infoChar]
        peripheralManager.removeAllServices()
        peripheralManager.add(service)
        peripheralManager.startAdvertising([
            CBAdvertisementDataServiceUUIDsKey: [QuickShareMacUUIDs.service],
            CBAdvertisementDataLocalNameKey: deviceName
        ])
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state == .poweredOn && discoverable {
            startDiscovery()
        }
    }

    func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String)
            ?? peripheral.name
            ?? "QuickShare Device"
        onPeerDiscovered?(peripheral.identifier.uuidString, name, RSSI.intValue)
    }

    func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        if peripheral.state == .poweredOn && discoverable {
            startBleAdvertising()
        }
    }

    static func sendNotification(title: String, body: String) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        let req = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(req)
    }
}
