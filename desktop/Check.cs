using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace DCIM {
  // --self-test accepts a unique run id, never a path, script or URL.
  // It uses the packaged renderer and independent, disposable WebView storage.
  internal sealed partial class Shell {
    string QA(string f) {return Path.Combine(Launch.Home, f);}
    void Record(string s) {File.AppendAllText(QA(Launch.Id+".log"),DateTime.Now.ToString("T")+" "+s+"\n",Launch.Utf8);}
    async Task<string> TestJS(string script) {
      return await core.ExecuteScriptAsync("(()=>{const b=t=>Array.from(document.querySelectorAll('button')).find(x=>x.textContent.trim()===t&&!x.disabled&&x.getClientRects().length);"+script+"})()");
    }
    async Task Until(string test,string label,int seconds=20) {
      var w=Stopwatch.StartNew();
      while(w.Elapsed.TotalSeconds<seconds) {
        if (await TestJS("return document.querySelector('[role=alert].bad')?.textContent||''")!="\"\"") throw new Exception(await TestJS("return document.querySelector('[role=alert].bad')?.textContent"));
        if(await TestJS("return !!("+test+")")=="true"){Record(label);return;}
        await Task.Delay(160);
      }
      File.WriteAllText(QA(Launch.Id+"-state.txt"),await TestJS("return document.body.innerText.slice(-1900)"),Launch.Utf8);
      throw new Exception("未通过自检 "+label);
    }
    Task Hit(string t) {return TestJS("b('"+t+"').click();return true");}
    async Task Snapshot(string f) {
      await Task.Delay(300);
      using(var file = new FileStream(QA(f+".png"),FileMode.Create,FileAccess.Write))
        await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
    }
    // The test driver supplies only data. Simulate the file selection on a disposable
    // profile without allowing any command-line path, URL or script to be executed.
    async Task ImportFile(string file, string caption) {
      var info=new FileInfo(QA(file));
      if (info.Length>8*1024*1024) throw new IOException("Self-test file too large");
      var base64=Convert.ToBase64String(File.ReadAllBytes(info.FullName));
      var injected=await TestJS("const proto=HTMLInputElement.prototype,orig=proto.click;let loaded=false;try{"+
        "proto.click=function(){const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('"+base64+"'),c=>c.charCodeAt(0))],'"+file+"'));this.files=dt.files;this.dispatchEvent(new Event('change'));loaded=true};b('"+caption+"').click();return loaded}finally{proto.click=orig}");
      if (injected!="true") throw new Exception("Test file control unavailable: "+caption);
    }
    async Task CheckRun() {
      await Until("document.querySelector('.bar')","desktop loaded");
      Record(core.Environment.BrowserVersionString);
      bool incoming=File.Exists(QA("incoming.json"));
      await Until("b('开始预审')&&document.querySelector('.decision')","report");
      await Snapshot("review");
        if(model.Installed && File.Exists(QA("model.flag"))){
          await Until("b('请模型追问')","model available");
          if(File.Exists(QA("cpu.flag"))){
            await TestJS("document.querySelector('button[aria-label=设置]').click()");
            await Until("document.querySelector('dialog input[type=checkbox]')","CPU option");
            await TestJS("document.querySelector('dialog input[type=checkbox]').click()");
            await Until("document.querySelector('dialog input[type=checkbox]:checked')","CPU selected");
            await TestJS("document.querySelector('dialog button[aria-label=关闭]').click()");
          }
          if(File.Exists(QA("cancel.flag"))){
            await Hit("请模型追问");
            await Until("b('停止生成')","cancel ready");
            await Task.Delay(200);
            await Hit("停止生成");
            await Until("!document.querySelector('dialog')&&b('请模型追问')","cancelled");
          }
          await Hit("请模型追问");
          await Until("b('重新追问')","model completed",280);
          File.WriteAllText(QA("response.txt"),await TestJS("return document.querySelector('.smart').innerText"),Launch.Utf8);
          if(File.Exists(QA("defense.flag"))){
            await Hit("模拟答辩");
            await Until("document.querySelector('textarea[aria-label=答辩内容]')","defense");
            await TestJS("const a=document.querySelector('textarea[aria-label=答辩内容]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(a,'拟保持 50% 稀疏度与相同点积，对照连续零和交错零，测量写入完成率。');a.dispatchEvent(new Event('input',{bubbles:true}))");
            await Until("b('提交回答')","answer");
            await Hit("提交回答");
            await Until("b('让模型追问这条答复')","defense model");
            await Hit("让模型追问这条答复");
            await Until("document.querySelector('.reason p.hint.wrap')?.innerText.length>5","follow up",280);
            File.WriteAllText(QA("follow-up.txt"),await TestJS("return document.querySelector('.reason p.hint.wrap').innerText"),Launch.Utf8);
            await Hit("创新预审");
            await Until("b('验证计划')","back to review");
          }
        }

      if(incoming){
        await ImportFile("incoming.json","导入");
        await Until("b('附到当前稿件')","validated attachment");
        await Hit("附到当前稿件");
        await Until("document.body.innerText.includes('双生实验 · 1')","attachment received");
        await Hit("导出复算任务");
      }else{
        await Hit("验证计划");
        await Until("b('导出双生任务')","experiment plan");
        await Hit("导出双生任务");
      }
      await Until("document.body.innerText.includes('已导出。')","task exported");
        await Hit("导出评审");
        await Until("b('保存 PDF')","export");
        await Hit("保存 PDF");
        for(int i=0;i<130 && !Directory.GetFiles(Launch.Home,"*-评审.pdf").Any();i++)await Task.Delay(150);
        if(!Directory.GetFiles(Launch.Home,"*-评审.pdf").Any())throw new IOException("PDF export failed");
        Record("PDF saved");
      await Task.Delay(250);
      Close();
    }
  }
}
