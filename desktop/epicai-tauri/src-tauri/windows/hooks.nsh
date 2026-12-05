; The Windows download used to be the Electron build (installed per user in %LOCALAPPDATA%\Programs\epic AI).
; Remove it before this one is installed, so there is one epic AI, one tray icon and one owner of Ctrl+Shift+Space and epicai:// links.
; Chats and memory are kept: they sync with the account (sign in again once).
!macro NSIS_HOOK_PREINSTALL
  IfFileExists "$LOCALAPPDATA\Programs\epic AI\Uninstall epic AI.exe" 0 epic_no_electron
    nsExec::Exec 'taskkill /F /IM "epic AI.exe"'
    Sleep 600
    ExecWait '"$LOCALAPPDATA\Programs\epic AI\Uninstall epic AI.exe" /S /KEEP_APP_DATA _?=$LOCALAPPDATA\Programs\epic AI'
    Delete "$LOCALAPPDATA\Programs\epic AI\Uninstall epic AI.exe"
    RMDir "$LOCALAPPDATA\Programs\epic AI"
  epic_no_electron:
!macroend
