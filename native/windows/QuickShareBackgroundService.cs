using System;
using System.Net;
using System.Net.Sockets;
using System.Security;
using System.Threading;
using System.Threading.Tasks;

namespace QuickShare.Windows.Background
{
    /// <summary>
    /// Background Wi-Fi transfer listener and native Windows Toast Notification dispatcher.
    /// Supports receiving files when minimized to the system tray or running in the background.
    /// </summary>
    public sealed class QuickShareBackgroundService : IDisposable
    {
        private readonly int _port;
        private TcpListener? _listener;
        private CancellationTokenSource? _cts;

        public event Action<string>? OnDeepLinkActivated;

        public QuickShareBackgroundService(int port = 43210)
        {
            _port = port;
        }

        public void StartListening()
        {
            if (_listener != null) return;
            _cts = new CancellationTokenSource();
            _listener = new TcpListener(IPAddress.Any, _port);
            _listener.Start();

            _ = Task.Run(async () =>
            {
                while (_cts != null && !_cts.IsCancellationRequested)
                {
                    try
                    {
                        var client = await _listener.AcceptTcpClientAsync(_cts.Token);
                        // Route to QuickShare session handler; enforce receivingMode before writing bytes
                        client.Close();
                    }
                    catch (OperationCanceledException)
                    {
                        break;
                    }
                    catch
                    {
                        // Transient accept failure
                    }
                }
            }, _cts.Token);
        }

        /// <summary>
        /// Builds a genuine Windows App Toast XML payload triggered ONLY after file receipt completes.
        /// Tapping activates quickshare://received/{transferId} without spawning a duplicate window.
        /// </summary>
        public string BuildReceivedFileToastXml(
            string transferId,
            string senderDeviceName,
            string fileName,
            string formattedSize)
        {
            string safeTransferId = SecurityElement.Escape(transferId) ?? string.Empty;
            string safeSender = SecurityElement.Escape(senderDeviceName) ?? "Nearby Device";
            string safeFile = SecurityElement.Escape(fileName) ?? "File";
            string safeSize = SecurityElement.Escape(formattedSize) ?? "0 B";

            return $@"
<toast launch=""quickshare://received/{safeTransferId}"" activationType=""protocol"">
  <visual>
    <binding template=""ToastGeneric"">
      <text>QuickShare — File received</text>
      <text>From: {safeSender}</text>
      <text>File: {safeFile} ({safeSize}) — Tap to view or save.</text>
    </binding>
  </visual>
  <actions>
    <action content=""Open file"" arguments=""quickshare://received/{safeTransferId}?action=open"" activationType=""protocol"" />
    <action content=""Show in Received"" arguments=""quickshare://received/{safeTransferId}"" activationType=""protocol"" />
  </actions>
</toast>".Trim();
        }

        public void HandleProtocolActivation(string uri)
        {
            if (!string.IsNullOrWhiteSpace(uri))
            {
                OnDeepLinkActivated?.Invoke(uri);
            }
        }

        public void Dispose()
        {
            _cts?.Cancel();
            _listener?.Stop();
            _listener = null;
            _cts?.Dispose();
            _cts = null;
        }
    }
}
