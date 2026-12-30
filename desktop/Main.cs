using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyProduct("审稿人二号 · Standalone")]
[assembly: AssemblyTitle("审稿人二号")]

namespace DCIM {
  internal static class Launch {
    internal static readonly string Id = "review", Name = "审稿人二号";
    internal static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    internal static readonly string Runtime = Path.Combine(Root, "Runtime");
    internal static readonly Encoding Utf8 = new UTF8Encoding(false);
    internal static string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DCIMReviewer");
    internal static bool Check;
    internal static string TestId = "";
    internal static EventWaitHandle Wake;
    internal static string Error = "";

    [STAThread]
    public static int Main(string[] args) {
      try {
        Guid id;
        if (args.Length == 2 && args[0] == "--self-test" && Guid.TryParseExact(args[1], "N", out id)) {
          TestId = id.ToString("N");
          Home = Path.Combine(Path.GetTempPath(), "dcim-reviewer-check-" + TestId);
          Check = true;
        }
        if (args.Length > 0 && args[0] == "--self-test" && !Check) return 2;
        Directory.CreateDirectory(Home);
        string key = "Local\\DCIMReviewer.1." + Id + "." + TestId;
        bool own;
        using (var single = new Mutex(true, key + ".process", out own))
        using (Wake = new EventWaitHandle(false, EventResetMode.AutoReset, key + ".focus")) {
          if (!own) { Wake.Set(); return 0; }
          AppDomain.CurrentDomain.AssemblyResolve += ResolveLibrary;
          Application.EnableVisualStyles();
          Application.SetCompatibleTextRenderingDefault(false);
          Start();
        }
      } catch (Exception ex) { Error = ex.GetBaseException().Message; }
      if (Check) {
        File.WriteAllText(Path.Combine(Home, Id + ".result"), Error == "" ? "PASS" : "FAIL\n" + Error, Utf8);
      } else if (Error != "") {
        MessageBox.Show("未能启动，请保留完整的 Runtime 目录，并确认已安装 Microsoft Edge WebView2 运行时。\n\n" + Error, Name, MessageBoxButtons.OK, MessageBoxIcon.Warning);
      }
      return Error == "" ? 0 : 1;
    }
    private static Assembly ResolveLibrary(object sender, ResolveEventArgs e) {
      string name = new AssemblyName(e.Name).Name;
      if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
      return Assembly.LoadFrom(Path.Combine(Runtime, name + ".dll"));
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static void Start() {
      CoreWebView2Environment.SetLoaderDllFolderPath(Runtime);
      using (var form = new Shell()) Application.Run(form);
    }
  }

  internal sealed partial class Shell : Form {
    const string Origin = "https://dcimreviewer.example";
    readonly WebView2 view = new WebView2();
    readonly LocalModel model = new LocalModel();
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 200000000, RecursionLimit = 12 };
    readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 240 };
    CoreWebView2 core;
    bool ending, waiting, ready, pending;
    DateTime closeStart;
    int outstanding;
    public Shell() {
      Text = "审稿人二号  ·  Reviewer #2  ·  独立版";
      BackColor = Color.White;
      Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
      AutoScaleMode = AutoScaleMode.None;
      StartPosition = FormStartPosition.CenterScreen;
      Rectangle area = Screen.FromPoint(Cursor.Position).WorkingArea;
      float scale;
      using (var g = Graphics.FromHwnd(IntPtr.Zero)) scale = g.DpiX / 96f;
      MinimumSize = new Size(Math.Min(760, area.Width), Math.Min(570, area.Height));
      ClientSize = new Size(Math.Min((int)(1586 * scale), area.Width - 32), Math.Min((int)(992 * scale), area.Height - 62));
      if (!Launch.Check && (area.Width / scale < 1540 || area.Height / scale < 930)) WindowState = FormWindowState.Maximized;
      if (Launch.Check) { Opacity = 0; ShowInTaskbar = false; }
      view.Dock = DockStyle.Fill;
      view.DefaultBackgroundColor = BackColor;
      view.AllowExternalDrop = false;
      Controls.Add(view);
      Shown += Initialize;
      tick.Tick += OnTick;
      tick.Start();
      FormClosing += OnClosing;
      FormClosed += (s, e) => { tick.Stop(); tick.Dispose(); model.Cancel(); view.Dispose(); };
    }
    private async void Initialize(object sender, EventArgs e) {
      try {
        string app = Path.Combine(Launch.Runtime, "app");
        if (!File.Exists(Path.Combine(app, "index.html"))) throw new FileNotFoundException("未找到 Runtime\\app\\index.html");
        var options = new CoreWebView2EnvironmentOptions();
        options.Language = "zh-CN";
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Launch.Home,"WebView"), options);
        if (ending) return;
        await view.EnsureCoreWebView2Async(env);
        if (ending) return;
        core = view.CoreWebView2;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsWebMessageEnabled = true;
        core.SetVirtualHostNameToFolderMapping("dcimreviewer.example", app, CoreWebView2HostResourceAccessKind.DenyCors);
        core.NavigationStarting += (s, n) => {
          if (!LocalAddress(n.Uri)) n.Cancel = true;
        };
        core.NavigationCompleted += (s, n) => {
          if (!ending && !n.IsSuccess && n.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) Fail("无法载入本机资源。"+n.WebErrorStatus);
        };
        core.PermissionRequested += (s, p) => { p.State = CoreWebView2PermissionState.Deny; };
        core.NewWindowRequested += (s, n) => { n.Handled = true; };
        core.WebMessageReceived += Message;
        core.ProcessFailed += (s, fail) => {
          if (fail.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited || fail.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
            Fail("页面进程结束。数据仍保存在本机，请重新打开程序。");
        };
        core.Navigate(Origin + "/index.html");
        if (Launch.Check) await CheckRun();
      } catch (Exception ex) { Fail(ex.ToString()); }
    }
    static bool LocalAddress(string raw) {
      Uri u;
      return Uri.TryCreate(raw, UriKind.Absolute, out u) && u.GetLeftPart(UriPartial.Authority) == Origin && u.AbsolutePath == "/index.html";
    }
    void Fail(string error) {
      if (ending) return;
      Launch.Error = error;
      ending = true; Close();
    }
    private void OnTick(object sender, EventArgs e) {
      if (ending) return;
      if (Launch.Wake.WaitOne(0)) pending = true;
      if (pending && ready) {
        pending = false;
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate(); BringToFront(); view.Focus();
      }
      if (!waiting) return;
      if (outstanding == 0 && (DateTime.UtcNow-closeStart).TotalMilliseconds >= 300) { ending = true; Close(); return; }
      if ((DateTime.UtcNow-closeStart).TotalSeconds > 8) {
        waiting = false;
        if (MessageBox.Show(this, "本地存储还未完成，强行退出可能丢失最近修改。要继续退出吗？", Launch.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes) {
          ending=true; Close();
        }
      }
    }
    private void OnClosing(object sender, FormClosingEventArgs e) {
      if (!ending && ready && e.CloseReason == CloseReason.UserClosing) {
        e.Cancel = true;
        if (!waiting) { closeStart = DateTime.UtcNow; waiting = true; model.Cancel(); }
        return;
      }
      ending = true;
    }
    async void Message(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
      if (ending || !LocalAddress(e.Source)) return;
      string id = "", answer;
      try {
        var args = json.Deserialize<Dictionary<string,string>>(e.WebMessageAsJson);
        string cmd = args["command"];
        if (cmd=="ready") { ready = true; return; }
        if (cmd=="busy") { outstanding++; return; }
        if (cmd=="idle") { if(outstanding>0) outstanding--; return; }
        id = args["id"];
        string body = await Dispatch(cmd,args);
        answer = json.Serialize(new { id, body });
      } catch(Exception ex) { if(Launch.Check) Record("Message error "+ex.GetBaseException().Message); answer = json.Serialize(new { id, error = ex.GetBaseException().Message }); }
      if (!ending && !view.IsDisposed) {
        try { core.PostWebMessageAsJson(answer); } catch (InvalidOperationException) { }
      }
    }
    async Task<string> Dispatch(string cmd, Dictionary<string,string> a) {
      switch(cmd) {
        case "save": return Save(a["name"], a["data"]);
        case "print": return await PrintReport(a["name"]);
        case "link":
          Uri u;
          if (!Uri.TryCreate(a["url"],UriKind.Absolute,out u) || u.Scheme!="https" || !u.IsDefaultPort || u.UserInfo!="" || (u.Host!="doi.org" && u.Host!="ieeexplore.ieee.org"))
            throw new IOException("无法打开此出版地址。");
          if (!Launch.Check) Process.Start(new ProcessStartInfo(u.AbsoluteUri) {UseShellExecute=true});
          return "ok";
        case "model": return model.Installed?"yes":"no";
        case "ask": return await Task.Run(()=>model.Ask(a["system"],a["context"],a["cpu"]=="1"));
        case "cancel": model.Cancel(); return "ok";
        default: throw new InvalidOperationException("不支持的本地操作。");
      }
    }
    string Target(string name, bool pdf) {
      string leaf = Path.GetFileName(name);
      string ext = Path.GetExtension(leaf).ToLowerInvariant();
      if (ext.Length < 2 || !(pdf ? ext==".pdf" : new []{".md",".csv",".txt",".json",".zip",".svg",".bib"}.Contains(ext))) throw new IOException("不支持此导出格式。");
      if (Launch.Check) return Path.Combine(Launch.Home,leaf);
      using (var box = new SaveFileDialog {
        FileName=leaf, AddExtension=true, RestoreDirectory=true, DefaultExt=ext.Substring(1), OverwritePrompt=true,
        Filter=ext.ToUpperInvariant().Substring(1)+" (*"+ext+")|*"+ext
      }) {
        if (box.ShowDialog(this)!=DialogResult.OK) return null;
        if(!String.Equals(Path.GetExtension(box.FileName),ext,StringComparison.OrdinalIgnoreCase)) throw new IOException("请保持文件扩展名 "+ext);
        return box.FileName;
      }
    }
    static void Commit(string temp,string target) {
      if(File.Exists(target)) File.Replace(temp,target,null);
      else File.Move(temp,target);
    }
    string Save(string name,string b64) {
      string target=Target(name,false);
      if (target==null) return "";
      string temp=target+"."+Guid.NewGuid().ToString("N")+".tmp";
      try { File.WriteAllBytes(temp,Convert.FromBase64String(b64)); Commit(temp,target); }
      finally { if(File.Exists(temp)) File.Delete(temp); }
      return "ok";
    }
    async Task<string> PrintReport(string name) {
      string target=Target(name,true);
      if (target==null) return "";
      string temp=Path.Combine(Path.GetDirectoryName(target),"."+Guid.NewGuid().ToString("N")+".pdf");
      outstanding++;
      try {
        var settings=core.Environment.CreatePrintSettings();
        settings.ShouldPrintBackgrounds=true;
        settings.ShouldPrintHeaderAndFooter=false;
        settings.PageWidth=210.0/25.4; settings.PageHeight=297.0/25.4;
        if (!await core.PrintToPdfAsync(temp,settings)) throw new IOException("打印 PDF 未完成。");
        Commit(temp,target);
      } finally { outstanding--; if(File.Exists(temp)) File.Delete(temp); }
      return "ok";
    }
  }
}
