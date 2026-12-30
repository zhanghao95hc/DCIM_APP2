param([switch]$Full)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Get-DcimStreamHash([IO.Stream]$Stream){
    $hash=[Security.Cryptography.SHA256]::Create()
    try {return [BitConverter]::ToString($hash.ComputeHash($Stream)).Replace('-','')} finally {$hash.Dispose()}
}
function Get-DcimSourceHash([string]$Path){
    $file=[IO.File]::OpenRead($Path)
    try {return Get-DcimStreamHash $file} finally {$file.Dispose()}
}
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..')).FullName
Set-Location -LiteralPath $root
$prefix='DCIM-Reviewer'
$base=Join-Path $root 'release'
$stem=$prefix+'-1.0-Windows-x64'
if($Full){$stem+='-Full'}else{$stem+='-Lite'}
$output=Join-Path $base ($stem+'.zip')
$temp=Join-Path (Join-Path $root '.cache') ($stem+'.'+[guid]::NewGuid().ToString('N')+'.tmp')
$inputs=@('README.md','审稿人二号.cmd')
$folder='release/审稿人二号/'
$inputs+=$folder+'审稿人二号.exe'
$inputs+=$folder+'使用说明.md'
$inputs+=$folder+'Runtime/app/index.html'
$inputs+=$folder+'Runtime/app/review.svg'
foreach($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll'){
    $inputs+=$folder+'Runtime/'+$dll
}
foreach($license in 'WebView2-LICENSE','WebView2-NOTICE','react','react-dom','scheduler','lucide-react','idb-keyval','fflate','pdfjs-dist'){
    $inputs+=$folder+'Runtime/Licenses/'+$license+'.txt'
}
foreach($file in Get-ChildItem -File -LiteralPath 'dist/assets'){
    if($file.Name -notmatch '^[\w.-]+-[\w-]{8}\.(css|js|mjs)$'){throw 'Unexpected frontend bundle'}
    $inputs+=$folder+'Runtime/app/assets/'+$file.Name
}
foreach($file in '01-零值写入预审.json','02-独立实验附件.json','示例说明.txt'){
    $inputs+=$folder+'示例/'+$file
}

foreach($part in 'cmaps','standard_fonts','wasm'){
    foreach($file in Get-ChildItem -File -LiteralPath (Join-Path 'node_modules/pdfjs-dist' $part)){
        if($file.Name -notmatch '^(LICENSE[\w-]*|[\w.-]+\.(bcmap|pfb|ttf|wasm|js))$'){throw 'Unknown PDF resource'}
        $inputs+=$folder+'Runtime/app/'+$part+'/'+$file.Name
    }
}
if($Full){
    $model=$folder+'Model/'
    foreach($part in 'review.gguf','llama-LICENSE.txt','qwen-LICENSE.txt','NOTICE.txt'){$inputs+=$model+$part}
    if((Get-DcimSourceHash (Join-Path $root ($model+'review.gguf'))) -ne '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597'){throw 'Unexpected model'}
    foreach($file in Get-ChildItem -File -LiteralPath ($model+'llama')){
        if($file.Name -match '^(ggml(-base|-cpu-[a-z0-9]+|-vulkan)?\.dll|libomp\.dll|llama\.dll|llama-completion\.exe|llama-completion-impl\.dll|llama-common\.dll|mtmd\.dll|LICENSE-LLVM-OpenMP)$'){$inputs+=$model+'llama/'+$file.Name}
    }
    if($inputs -notcontains ($model+'llama/llama-completion.exe')){throw 'Missing inference runtime'}
}
# The manifest is explicit. Never include the release tree or a local data folder wholesale.
$archive=[IO.Compression.ZipFile]::Open($temp,[IO.Compression.ZipArchiveMode]::Create)
try{
    foreach($src in $inputs){
        $source=Get-Item -LiteralPath (Join-Path $root $src)
        if($source.Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Unexpected link $src"}
        $level=[IO.Compression.CompressionLevel]::Optimal
        if($source.Length -gt 100MB){$level=[IO.Compression.CompressionLevel]::NoCompression}
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$source.FullName,($prefix+'/'+$src),$level)
    }
}finally{$archive.Dispose()}
$zip=[IO.Compression.ZipFile]::OpenRead($temp)
try{
    if($zip.Entries.Count -ne $inputs.Count){throw 'Unexpected archive file count'}
    foreach($src in $inputs){
        $entry=$zip.GetEntry($prefix+'/'+$src)
        $info=Get-Item -LiteralPath (Join-Path $root $src)
        if(!$entry -or $entry.Length -ne $info.Length -or !$info.Length){throw "Archive length mismatch $src"}
        $stream=$entry.Open()
        try{$actual=(Get-DcimStreamHash $stream)}finally{$stream.Dispose()}
        if($actual -ne (Get-DcimSourceHash $info.FullName)){throw "Archive hash mismatch $src"}
    }
}finally{$zip.Dispose()}
if(Test-Path -LiteralPath $output){[IO.File]::Replace($temp,$output,[System.Management.Automation.Language.NullString]::Value)}else{[IO.File]::Move($temp,$output)}
$digest=(Get-DcimSourceHash $output).ToLowerInvariant()
$summary=$digest+'  '+[IO.Path]::GetFileName($output)
[IO.File]::WriteAllText($output+'.sha256',$summary+[Environment]::NewLine,[Text.Encoding]::ASCII)
Write-Output "Verified $($inputs.Count) packaged files"
Write-Output $summary
