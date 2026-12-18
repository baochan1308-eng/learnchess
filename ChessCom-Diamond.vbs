' Chess.com Diamond Mastery (Stockfish 19 Full + CEE CAPS2) - Silent Desktop App Launcher
' Double-click to open as a native standalone Desktop App (zero black console window!)
Option Explicit
Dim fso, shell, appDir, nodePath, serverJs, http, isRunning, i, browserPath, candidates, p

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)
serverJs = appDir & "\viewer\server.js"

Function CheckHealth()
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 500, 500, 500, 500
  http.Open "GET", "http://127.0.0.1:4321/api/health", False
  http.Send
  CheckHealth = (Err.Number = 0 And http.Status = 200)
  On Error GoTo 0
End Function

Function FindNode()
  Dim testPaths, tp, execObj
  testPaths = Array( _
    "C:\Program Files\nodejs\node.exe", _
    "C:\Program Files (x86)\nodejs\node.exe", _
    shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\nodejs\node.exe") _
  )
  On Error Resume Next
  Set execObj = shell.Exec("cmd /c where node")
  If Err.Number = 0 Then
    Dim outLine
    outLine = Trim(execObj.StdOut.ReadLine())
    If Len(outLine) > 0 And fso.FileExists(outLine) Then
      FindNode = outLine
      Exit Function
    End If
  End If
  On Error GoTo 0
  For Each tp In testPaths
    If fso.FileExists(tp) Then
      FindNode = tp
      Exit Function
    End If
  Next
  FindNode = ""
End Function

isRunning = CheckHealth()
If Not isRunning Then
  nodePath = FindNode()
  If nodePath = "" Then
    MsgBox "Khong tim thay Node.js tren may nay!" & vbCrLf & vbCrLf & "Hay cai Node.js LTS tai https://nodejs.org/ roi mo lai ung dung.", vbExclamation, "Chess.com Diamond (SF19)"
    WScript.Quit 1
  End If
  shell.CurrentDirectory = appDir
  ' Start server completely hidden (0 = SW_HIDE)
  shell.Run """" & nodePath & """ """ & serverJs & """", 0, False
  For i = 1 To 30
    WScript.Sleep 300
    If CheckHealth() Then Exit For
  Next
End If

' Open as native Desktop App window (--app mode = no browser address bar or tabs!)
candidates = Array( _
  "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", _
  "C:\Program Files\Microsoft\Edge\Application\msedge.exe", _
  "C:\Program Files\Google\Chrome\Application\chrome.exe", _
  "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe", _
  shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe") _
)
browserPath = ""
For Each p In candidates
  If fso.FileExists(p) Then
    browserPath = p
    Exit For
  End If
Next

If browserPath <> "" Then
  shell.Run """" & browserPath & """ --app=http://localhost:4321/ --window-size=1320,860", 1, False
Else
  shell.Run "http://localhost:4321/", 1, False
End If
