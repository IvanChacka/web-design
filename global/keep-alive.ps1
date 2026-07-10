$vitePid = $null
$url = "http://localhost:5175/"

while ($true) {
  # Check if Vite is responding
  try {
    $req = [System.Net.WebRequest]::Create($url)
    $req.Timeout = 5000
    $resp = $req.GetResponse()
    $resp.Close()
    # OK
  } catch {
    Write-Host "[$(Get-Date -Format HH:mm:ss)] Vite not responding, restarting..."
    if ($vitePid) { 
      try { Stop-Process -Id $vitePid -Force -ErrorAction SilentlyContinue } catch {}
    }
    $proc = Start-Process -PassThru -WorkingDirectory "D:\ivan\global" -FilePath "node.exe" -ArgumentList ".\node_modules\vite\bin\vite.js --host --port 5175" -NoNewWindow
    $vitePid = $proc.Id
    Write-Host "[$(Get-Date -Format HH:mm:ss)] Started Vite (PID: $vitePid)"
  }
  
  # Check backend
  try {
    $req2 = [System.Net.WebRequest]::Create("http://localhost:3001/")
    $req2.Timeout = 3000
    $resp2 = $req2.GetResponse()
    $resp2.Close()
  } catch {
    Write-Host "[$(Get-Date -Format HH:mm:ss)] Backend not responding, restarting..."
    $proc2 = Start-Process -PassThru -WorkingDirectory "D:\ivan\global\server" -FilePath "node.exe" -ArgumentList "inline-server.mjs" -NoNewWindow
    Write-Host "[$(Get-Date -Format HH:mm:ss)] Started backend (PID: $($proc2.Id))"
  }
  
  Start-Sleep -Seconds 30
}
