@echo off
setlocal
cd /d "%~dp0"

echo Nexora local launcher
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js is not installed or not on PATH.
  echo Install Node.js 20 or newer, then run this file again.
  goto failed
)

where npm >nul 2>&1
if errorlevel 1 (
  echo ERROR: npm was not found. Reinstall Node.js with npm included.
  goto failed
)

if not exist .env (
  echo Creating local .env settings...
  node -e "const fs=require('fs'),crypto=require('crypto');const text=fs.readFileSync('.env.example','utf8').replace(/^JWT_SECRET=.*$/m,'JWT_SECRET='+crypto.randomBytes(48).toString('hex'));fs.writeFileSync('.env',text)"
  if errorlevel 1 goto failed
)

node -e "require.resolve('express');require.resolve('vite')" >nul 2>&1
if errorlevel 1 (
  echo Installing project packages. This needs an internet connection the first time.
  call npm install
  if errorlevel 1 goto failed
)

set "MONGO_EXE="
for %%F in ("%~dp0.test-cache\mongodb-binaries\mongod*.exe") do set "MONGO_EXE=%%~fF"
if not defined MONGO_EXE (
  where mongod >nul 2>&1
  if errorlevel 1 (
    echo ERROR: MongoDB was not found.
    echo Install MongoDB Community Server, or run npm test once to cache the MongoDB binary under:
    echo %~dp0.test-cache\mongodb-binaries
    goto failed
  )
  set "MONGO_EXE=mongod"
)

if not exist data\local-mongo mkdir data\local-mongo

node -e "const n=require('net'),s=n.connect(27017,'127.0.0.1');s.on('connect',()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));setTimeout(()=>process.exit(1),1500)" >nul 2>&1
if errorlevel 1 (
  echo Starting local MongoDB...
  start "Nexora MongoDB" /min "%MONGO_EXE%" --dbpath "%CD%\data\local-mongo" --port 27017 --bind_ip 127.0.0.1 --quiet
  for /l %%i in (1,1,30) do (
    node -e "const n=require('net'),s=n.connect(27017,'127.0.0.1');s.on('connect',()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));setTimeout(()=>process.exit(1),1000)" >nul 2>&1
    if not errorlevel 1 goto mongo_ready
    timeout /t 1 /nobreak >nul
  )
  goto mongo_failed
)

:mongo_ready
echo Preparing demo accounts and events...
call npm run seed
if errorlevel 1 goto failed

echo.
echo Nexora is starting. Open http://localhost:3000 in your browser.
echo Keep this window open while using the app. Press Ctrl+C to stop it.
echo.
call npm start
goto end

:mongo_failed
echo ERROR: MongoDB did not start on port 27017.
echo Check whether another MongoDB instance is using that port.
goto failed

:failed
echo.
echo Nexora could not start. Read the error above, fix that item, then run run-nexora.cmd again.
pause

:end
endlocal
