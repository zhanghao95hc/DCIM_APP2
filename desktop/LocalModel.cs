using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Threading.Tasks;

namespace DCIM {
  // No daemon, prompt arguments, network API, or model training. One process per request.
  internal sealed class LocalModel {
    readonly string folder=Path.Combine(Launch.Root,"Model");
    readonly object gate=new object();
    Process running;
    bool inUse,cancelled;
    string Program {get{return Path.Combine(folder,"llama","llama-completion.exe");}}
    public bool Installed {
      get {
        var file=new FileInfo(Path.Combine(folder,"review.gguf"));
        return File.Exists(Program) && file.Exists && file.Length==2497281120L;
      }
    }
    static string Clean(string s,int max) {
      return (s.Length>max?s.Substring(0,max):s).Replace("<|","〈|").Replace("|>","|〉").Replace("\0","").Trim();
    }
    public void Cancel(){
      lock(gate) {
        if(!inUse)return;
        cancelled=true;
        if (running!=null) {try{if(!running.HasExited)running.Kill();}catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}}
      }
    }
    public string Ask(string instructions,string context,bool cpu) {
      lock(gate) {
        if(inUse)throw new InvalidOperationException("另一个追问尚未结束。");
        inUse=true;cancelled=false;
      }
      try{
        if(!Installed)throw new IOException("找不到完整的本地模型。规则预审仍可使用。");
        var input="<|im_start|>system\n"+Clean(instructions,1000)+"<|im_end|>\n<|im_start|>user\n"+Clean(context,5100)+"<|im_end|>\n<|im_start|>assistant\n";
        var text=WithPipe(input,cpu);
        lock(gate){if(cancelled)throw new OperationCanceledException("已停止生成");}
        if(text==null && !cpu)text=WithPipe(input,true);
        if(String.IsNullOrWhiteSpace(text))throw new IOException("本机推理未完成。请检查 Model 目录和可用内存，或在设置中启用仅 CPU。");
        return text;
      } finally {
        lock(gate){inUse=false;running=null;}
      }
    }
    string WithPipe(string input,bool cpu) {
      string name="DCIMReviewer-"+Guid.NewGuid().ToString("N");
      var acl=new PipeSecurity();
      acl.SetAccessRuleProtection(true,false);
      acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.FullControl,AccessControlType.Allow));
      using(var pipe=new NamedPipeServerStream(name,PipeDirection.Out,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,65536,65536,acl)){
        return Generate(@"\\.\pipe\"+name,cpu,pipe,Launch.Utf8.GetBytes(input));
      }
    }
    string Generate(string prompt,bool cpu,NamedPipeServerStream pipe,byte[] input) {
      int threads=Math.Min(8,Math.Max(1,Environment.ProcessorCount/2));
      string args="-m ../review.gguf -f \""+prompt+"\" -c 8192 -t "+threads+
        " -n 512 --seed 14 --temp 0.25 --no-warmup --no-display-prompt --no-conversation --simple-io --no-escape --color off"+
        (cpu?" -ngl 0 --device none":"");
      var start=new ProcessStartInfo(Program,args){
        WorkingDirectory=Path.GetDirectoryName(Program),UseShellExecute=false,CreateNoWindow=true,
        RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Launch.Utf8,StandardErrorEncoding=Launch.Utf8
      };
      start.EnvironmentVariables["LLAMA_CACHE"]=Path.Combine(Launch.Home,"ModelCache");
      using(var p=new Process {StartInfo=start}) {
        lock(gate){
          if(cancelled)throw new OperationCanceledException("已停止生成");
          p.Start();running=p;
        }
        try {
          var output=p.StandardOutput.ReadToEndAsync();
          var errors=p.StandardError.ReadToEndAsync();
          var incoming=pipe.BeginWaitForConnection(null,null);
          int attempts=0;
          while(!incoming.AsyncWaitHandle.WaitOne(120)) {
            if(p.HasExited)return null;
            if(++attempts>125){p.Kill();throw new IOException("无法连接本机推理进程。");}
          }
          pipe.EndWaitForConnection(incoming);
          pipe.Write(input,0,input.Length);
          pipe.Flush();
          pipe.WaitForPipeDrain();
          pipe.Disconnect();
          if(!p.WaitForExit(cpu?200000:85000)){
            try{p.Kill();p.WaitForExit(3000);}catch(InvalidOperationException){}
            throw new IOException("本机推理超时。请缩短原稿或在设置中选择仅 CPU。");
          }
          Task.WaitAll(output,errors);
          lock(gate){ if(cancelled)throw new OperationCanceledException("已停止生成"); }
          if (p.ExitCode!=0) return null;
          string text=output.Result.Replace("[end of text]","").Replace("<|im_end|>","").Trim();
          if(Launch.Check && text.Length==0)File.WriteAllText(Path.Combine(Launch.Home,"model-error.txt"),errors.Result,Launch.Utf8);
          return text.Length==0?null:text;
        } finally{lock(gate){try{if(!p.HasExited)p.Kill();}catch(InvalidOperationException){} running=null;}}
      }
    }
  }
}
