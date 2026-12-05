; Kun's NSIS hooks (bundle.windows.nsis.installerHooks in tauri.conf.json).
;
; Kun moved from a per-machine .msi to a per-user NSIS install (0.3.6): a per-machine install needs
; administrator rights for every update, so each auto-update raised a UAC prompt. The first NSIS
; update installs Kun for this user and then removes the old per-machine .msi, so the computer keeps
; one Kun. Removing it is the last UAC prompt; later updates never elevate.

!macro NSIS_HOOK_POSTINSTALL
  ; The .msi registered itself in the 64-bit HKLM uninstall list, keyed by its product code.
  SetRegView 64
  StrCpy $R0 0
  ${Do}
    EnumRegKey $R1 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall" $R0
    ${If} $R1 == ""
      ${Break}
    ${EndIf}
    IntOp $R0 $R0 + 1
    ReadRegStr $R2 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\$R1" "DisplayName"
    ReadRegDWORD $R3 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\$R1" "WindowsInstaller"
    ${If} $R2 == "${PRODUCTNAME}"
    ${AndIf} $R3 = 1
      ExecWait '"$SYSDIR\msiexec.exe" /x $R1 /passive /norestart'
      ${Break}
    ${EndIf}
  ${Loop}
  SetRegView lastused
!macroend
