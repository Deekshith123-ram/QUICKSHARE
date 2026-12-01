import UIKit
import Capacitor

class QuickShareViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(QuickShareNativePlugin())
    }
}
