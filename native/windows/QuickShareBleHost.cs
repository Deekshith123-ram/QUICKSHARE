using System;
using System.Collections.Generic;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Windows.Devices.Bluetooth.Advertisement;
using Windows.Devices.Bluetooth.GenericAttributeProfile;
using Windows.Devices.Radios;
using Windows.UI.Notifications;

namespace QuickShare.Windows
{
    /// <summary>
    /// Native Windows WinRT Bluetooth LE discovery & advertising host for QuickShare.
    /// Pairs with local TCP/Wi-Fi Direct or WebRTC DataChannel for high-speed file transfers.
    /// </summary>
    public sealed class QuickShareBleHost
    {
        public static readonly Guid ServiceUuid = Guid.Parse("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d");
        public static readonly Guid InfoCharUuid = Guid.Parse("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e");
        public static readonly Guid HandshakeCharUuid = Guid.Parse("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6f");

        private BluetoothLEAdvertisementWatcher? _watcher;
        private GattServiceProvider? _gattProvider;

        public event Action<string, string, short>? PeerDiscovered;

        public async Task<bool> IsBluetoothEnabledAsync()
        {
            var radios = await Radio.GetRadiosAsync();
            foreach (var radio in radios)
            {
                if (radio.Kind == RadioKind.Bluetooth)
                {
                    return radio.State == RadioState.On;
                }
            }
            return false;
        }

        public void StartScanning()
        {
            _watcher = new BluetoothLEAdvertisementWatcher
            {
                ScanningMode = BluetoothLEScanningMode.Active
            };
            _watcher.AdvertisementFilter.Advertisement.ServiceUuids.Add(ServiceUuid);
            _watcher.Received += (sender, args) =>
            {
                var name = string.IsNullOrWhiteSpace(args.Advertisement.LocalName)
                    ? "QuickShare Device"
                    : args.Advertisement.LocalName;
                PeerDiscovered?.Invoke(args.BluetoothAddress.ToString("X"), name, args.RawSignalStrengthInDBm);
            };
            _watcher.Start();
        }

        public void StopScanning()
        {
            _watcher?.Stop();
            _watcher = null;
        }

        public async Task StartAdvertisingAsync(string deviceId, string deviceName, string pairingCode, int tcpPort)
        {
            var result = await GattServiceProvider.CreateAsync(ServiceUuid);
            if (result.Error != Windows.Devices.Bluetooth.BluetoothError.Success)
            {
                throw new InvalidOperationException($"Failed to initialize GATT service: {result.Error}");
            }

            _gattProvider = result.ServiceProvider;

            var infoParams = new GattLocalCharacteristicParameters
            {
                CharacteristicProperties = GattCharacteristicProperties.Read,
                ReadProtectionLevel = GattProtectionLevel.Plain
            };
            var infoCharResult = await _gattProvider.Service.CreateCharacteristicAsync(InfoCharUuid, infoParams);
            if (infoCharResult.Error == Windows.Devices.Bluetooth.BluetoothError.Success)
            {
                infoCharResult.Characteristic.ReadRequested += async (sender, args) =>
                {
                    var deferral = args.GetDeferral();
                    var request = await args.GetRequestAsync();
                    var payload = JsonSerializer.Serialize(new
                    {
                        deviceId,
                        deviceName,
                        platform = "Windows",
                        pairingCode,
                        tcpPort
                    });
                    request.RespondWithValue(Encoding.UTF8.GetBytes(payload).AsBuffer());
                    deferral.Complete();
                };
            }

            _gattProvider.StartAdvertising(new GattServiceProviderAdvertisingParameters
            {
                IsConnectable = true,
                IsDiscoverable = true
            });
        }

        public void StopAdvertising()
        {
            _gattProvider?.StopAdvertising();
            _gattProvider = null;
        }

        public static void ShowWindowsToast(string appId, string title, string message)
        {
            var template = ToastNotificationManager.GetTemplateContent(ToastTemplateType.ToastText02);
            var textNodes = template.GetElementsByTagName("text");
            textNodes[0].AppendChild(template.CreateTextNode(title));
            textNodes[1].AppendChild(template.CreateTextNode(message));
            var toast = new ToastNotification(template);
            ToastNotificationManager.CreateToastNotifier(appId).Show(toast);
        }
    }
}
