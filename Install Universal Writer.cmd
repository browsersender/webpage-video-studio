@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
echo Universal Writer for Antigravity, Claude and Codex
echo This installs the local MCP tools and writing skill for your detected desktop clients.
echo Pass --target antigravity, --target claude, --target codex, or --target all to choose explicitly.
echo It does not publish, run a paid search, or generate media.
set "WRITER_NODE="
for /f "delims=" %%I in ('where.exe node.exe 2^>nul') do if not defined WRITER_NODE set "WRITER_NODE=%%I"
if defined WRITER_NODE "%WRITER_NODE%" -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if errorlevel 1 set "WRITER_NODE="
if defined WRITER_NODE goto run
set "ARCH=x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "ARCH=arm64"
set "BUNDLE=node-v24.24.0-win-%ARCH%"
set "WRITER_NODE=%CD%\.runtime\%BUNDLE%\node.exe"
if exist "%WRITER_NODE%" goto run
echo Downloading verified portable Node.js from nodejs.org into this folder.
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $hash=if($env:ARCH -eq 'arm64'){'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f'}else{'97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'}; $dir=[IO.Directory]::CreateDirectory((Join-Path $PWD '.runtime')); $zip=Join-Path $dir.FullName ([guid]::NewGuid().ToString()+'.zip'); try { Invoke-WebRequest -UseBasicParsing -Uri ('https://nodejs.org/dist/v24.24.0/'+$env:BUNDLE+'.zip') -OutFile $zip; $stream=[IO.File]::OpenRead($zip); try{$actual=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($stream)).Replace('-','')}finally{$stream.Dispose()}; if($actual -ne $hash){throw 'Node checksum mismatch'}; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($zip,$dir.FullName) } finally {if(Test-Path -LiteralPath $zip){Remove-Item -LiteralPath $zip}}"
if errorlevel 1 goto failed
:run
for %%I in ("%WRITER_NODE%") do set "PATH=%%~dpI;%PATH%"
"%WRITER_NODE%" scripts\install-mcp.mjs %*
if errorlevel 1 goto failed
if not defined WRITER_SETUP_TEST pause
exit /b 0
:failed
echo Setup was not verified. See the message above and docs\MCP.md.
if not defined WRITER_SETUP_TEST pause
exit /b 1
