!macro customCheckAppRunning
  ${if} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    DetailPrint "$(appClosing)"
    System::Call 'kernel32::SetEnvironmentVariable(t "FLIPBOOK_EXE", t "$INSTDIR\${APP_EXECUTABLE_FILENAME}")'
    closeFlipbook:
    nsExec::Exec `"$PowerShellPath" -NoProfile -NonInteractive -Command "${CLOSE_FLIPBOOK}"`
    Pop $R0
    ${if} $R0 != 0
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY closeFlipbook
      SetErrorLevel 2
      Quit
    ${endIf}
  ${endIf}
!macroend
