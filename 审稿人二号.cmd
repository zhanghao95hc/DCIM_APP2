@echo off
setlocal
chcp 65001 >nul
set "app=%~dp0release\审稿人二号\审稿人二号.exe"
if not exist "%app%" (
    echo Run npm ci and npm run desktop first.
    exit /b 2
)
if /i "%~1"=="--self-test" goto check
start "" "%app%"
exit /b %ERRORLEVEL%
:check
if "%~2"=="" exit /b 2
start "" /wait "%app%" --self-test "%~2"
exit /b %ERRORLEVEL%
