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

!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DetailPrint "Disconnecting your agents"
    System::Call 'kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1")'
    nsExec::Exec /TIMEOUT=120000 `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\resources\app.asar\desktop\disconnect.js"`
    Pop $R0
    ${if} $R0 != 0
      MessageBox MB_OK|MB_ICONEXCLAMATION "Flipbook could not disconnect every agent. To finish, remove $\"flipbook$\" from the MCP servers in your agent's settings." /SD IDOK
    ${endIf}
  ${endIf}
!macroend

!ifndef BUILD_UNINSTALLER
  !define MUI_FINISHPAGE_TITLE "Flipbook is installed"
  !define MUI_FINISHPAGE_TEXT "Next, connect your agent. Press Connect beside it in Flipbook, then start a new chat in your agent."
  !define MUI_FINISHPAGE_RUN_TEXT "Open Flipbook"

  !macro customPageAfterChangeDir
    Var folderField
    Var folderNote
    Var desktopBox
    Var startBox
    Var onDesktop
    Var inStart

    Function nameFolder
      StrCpy $R1 $R0 2 1
      StrCpy $R2 $R0 2
      ${If} $R1 == ":\"
      ${OrIf} $R2 == "\\"
        System::Call 'kernel32::GetFullPathNameW(w R0, i ${NSIS_MAX_STRLEN}, w .R0, p 0)'
      ${EndIf}
      ${Do}
        StrCpy $R1 $R0 1 -1
        ${If} $R1 != "\"
          ${ExitDo}
        ${EndIf}
        StrCpy $R0 $R0 -1
      ${Loop}
      ${GetFileName} $R0 $R1
      ${If} $R1 != "${APP_FILENAME}"
      ${AndIf} $R0 != $perUserInstallationFolder
        StrCpy $R0 "$R0\${APP_FILENAME}"
      ${EndIf}
    FunctionEnd

    Function checkFolder
      StrCpy $R1 ""
      StrCpy $R2 $R0 2 1
      StrCpy $R3 $R0 2
      ${If} $R2 != ":\"
      ${AndIf} $R3 != "\\"
        StrCpy $R1 "Type the whole folder, such as C:\Apps\Flipbook."
        Return
      ${EndIf}
      ${If} ${FileExists} "$R0\${APP_EXECUTABLE_FILENAME}"
      ${AndIf} ${FileExists} "$R0\resources\app.asar"
        Return
      ${EndIf}
      ${If} $R0 == $perUserInstallationFolder
      ${AndIf} ${FileExists} "$R0\${UNINSTALL_FILENAME}"
        Return
      ${EndIf}
      ${DirState} "$R0" $R2
      ${If} $R2 == 1
        StrCpy $R1 "This folder has other files in it:$\r$\n$R0$\r$\n$\r$\nFlipbook needs a folder of its own, because removing Flipbook removes its folder. Choose another one."
        Return
      ${EndIf}
      ClearErrors
      CreateDirectory "$R0"
      GetTempFileName $R2 "$R0"
      ${If} ${Errors}
        StrCpy $R1 "Flipbook can't be put in this folder:$\r$\n$R0$\r$\n$\r$\nChoose one you can save files in."
        ClearErrors
      ${Else}
        Delete "$R2"
      ${EndIf}
      RMDir "$R0"
      ClearErrors
    FunctionEnd

    Function noteFolder
      Pop $0
      ${NSD_GetText} $folderField $0
      ${If} $perUserInstallationFolder == ""
        StrCpy $1 ""
      ${ElseIf} $0 == $perUserInstallationFolder
        StrCpy $1 "This replaces the Flipbook you have. Your designs and connected agents stay."
      ${Else}
        StrCpy $1 "This moves Flipbook here. Your designs stay, but press Connect again in Flipbook for each agent, because agents remember the old folder."
      ${EndIf}
      ${NSD_SetText} $folderNote $1
    FunctionEnd

    Function browseFolder
      Pop $0
      ${NSD_GetText} $folderField $0
      ${GetParent} $0 $0
      nsDialogs::SelectFolderDialog "Choose where to put the Flipbook folder" $0
      Pop $R0
      ${If} $R0 != error
        Call nameFolder
        ${NSD_SetText} $folderField $R0
      ${EndIf}
    FunctionEnd

    Function choicesShow
      !insertmacro MUI_HEADER_TEXT "Install Flipbook" "Change what you like, or just press Install."
      nsDialogs::Create 1018
      Pop $0
      ${NSD_CreateLabel} 0 0 100% 10u "Folder"
      Pop $0
      ${NSD_CreateDirRequest} 0 12u 234u 13u "$INSTDIR"
      Pop $folderField
      ${NSD_OnChange} $folderField noteFolder
      ${NSD_CreateBrowseButton} 240u 11u 60u 15u "Browse..."
      Pop $0
      ${NSD_OnClick} $0 browseFolder
      ${NSD_CreateLabel} 0 30u 100% 20u ""
      Pop $folderNote
      ${NSD_CreateCheckbox} 0 58u 100% 12u "Add a shortcut to the desktop"
      Pop $desktopBox
      ${NSD_SetState} $desktopBox $onDesktop
      ${NSD_CreateCheckbox} 0 74u 100% 12u "Add Flipbook to the Start menu"
      Pop $startBox
      ${NSD_SetState} $startBox $inStart
      Push $folderField
      Call noteFolder
      GetDlgItem $0 $HWNDPARENT 3
      ShowWindow $0 ${SW_HIDE}
      GetDlgItem $0 $HWNDPARENT 1
      SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^InstallBtn)"
      ${NSD_SetFocus} $0
      nsDialogs::Show
    FunctionEnd

    Function choicesLeave
      ${NSD_GetText} $folderField $R0
      Call nameFolder
      Call checkFolder
      ${If} $R1 != ""
        MessageBox MB_OK|MB_ICONEXCLAMATION "$R1"
        Abort
      ${EndIf}
      StrCpy $INSTDIR $R0
      ${NSD_GetState} $desktopBox $onDesktop
      ${NSD_GetState} $startBox $inStart
    FunctionEnd

    Page custom choicesShow choicesLeave
  !macroend

  !macro customInit
    ${If} $installMode == "all"
      MessageBox MB_OK|MB_ICONEXCLAMATION "Flipbook installs for one person only. Run its installer without /allusers." /SD IDOK
      SetErrorLevel 2
      Quit
    ${EndIf}
    StrCpy $onDesktop 1
    StrCpy $inStart 1
    ${If} $perUserInstallationFolder != ""
    ${AndIfNot} ${FileExists} "$DESKTOP\${SHORTCUT_NAME}.lnk"
      StrCpy $onDesktop 0
    ${EndIf}
    ${If} $perUserInstallationFolder != ""
    ${AndIfNot} ${FileExists} "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
      StrCpy $inStart 0
    ${EndIf}
    ${If} ${Silent}
      StrCpy $R0 $INSTDIR
      Call nameFolder
      Call checkFolder
      ${If} $R1 != ""
        SetErrorLevel 2
        Quit
      ${EndIf}
      StrCpy $INSTDIR $R0
    ${EndIf}
  !macroend

  !macro setShortcut WANTED LINK
    ${If} ${WANTED} == 1
      CreateShortCut "${LINK}" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      ClearErrors
      WinShell::SetLnkAUMI "${LINK}" "${APP_ID}"
    ${Else}
      WinShell::UninstShortcut "${LINK}"
      Delete "${LINK}"
    ${EndIf}
  !macroend

  !macro customInstall
    Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
    RMDir "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
    !insertmacro setShortcut $onDesktop "$newDesktopLink"
    !insertmacro setShortcut $inStart "$newStartMenuLink"
    ${If} $inStart != 1
      StrCpy $launchLink "$appExe"
    ${EndIf}
    WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" InstallLocation "$INSTDIR"
  !macroend
!endif
