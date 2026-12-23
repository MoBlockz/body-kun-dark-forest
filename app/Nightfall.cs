using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class Nightfall : Form {
    readonly bool testing = Array.IndexOf(Environment.GetCommandLineArgs(),"--smoke-test") >= 0;
    readonly WebView2 view = new WebView2();
    [STAThread] static void Main() {
        Application.EnableVisualStyles();
        Application.Run(new Nightfall());
    }
    Nightfall() {
        Text = "Nightfall — Blackpine Grove";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.Black;
        MinimumSize = new Size(680,420);
        ClientSize = new Size(1152,648);
        StartPosition = FormStartPosition.CenterScreen;
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = Color.Black;
        Controls.Add(view);
    }
    protected override async void OnShown(EventArgs e) {
        base.OnShown(e);
        try {
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Nightfall","WebView");
            var env = await CoreWebView2Environment.CreateAsync(null,profile);
            await view.EnsureCoreWebView2Async(env);
            var core = view.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.NewWindowRequested += (s,a) => a.Handled = true;
            core.NavigationStarting += (s,a) => a.Cancel = a.Uri != "about:blank" && !a.Uri.StartsWith("data:text/html");
            core.WebMessageReceived += (s,a) => {
                if (a.TryGetWebMessageAsString() != "fullscreen") return;
                bool full = FormBorderStyle == FormBorderStyle.None;
                WindowState = FormWindowState.Normal;
                FormBorderStyle = full ? FormBorderStyle.Sizable : FormBorderStyle.None;
                if (!full) WindowState = FormWindowState.Maximized;
            };
            if (testing) core.NavigationCompleted += async (sender,args) => {
                try {
                    string result = await core.ExecuteScriptAsync(@"(() => {
                      const error = document.querySelector('#errBox');
                      const play = document.querySelector('[data-mode=roam]');
                      if (!play || !error || error.textContent) return false;
                      play.click();
                      return document.querySelector('#startOverlay').classList.contains('hidden') &&
                        !!document.querySelector('canvas').getContext('webgl2');
                    })()");
                    Environment.ExitCode = result == "true" ? 0 : 2;
                } catch { Environment.ExitCode = 3; }
                Close();
            };
            using (var r = new StreamReader(typeof(Nightfall).Assembly.GetManifestResourceStream("game.html")))
                core.NavigateToString(r.ReadToEnd());
            view.Focus();
        } catch(Exception ex) {
            if (testing) { Environment.ExitCode = 4; Close(); return; }
            MessageBox.Show("Nightfall needs Microsoft Edge WebView2 Runtime.\n"+ex.Message, Text);
            Close();
        }
    }
}
