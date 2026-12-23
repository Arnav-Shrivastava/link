# Presses keys from a separate process, so Link sees them as real user input.
# Example: keys.ps1 -Keys 0x11,0x20 (Ctrl+Space). -Move nudges the mouse instead.
param([byte[]]$Keys = @(), [int]$Move = 0, [int]$HoldMs = 60)
Add-Type -Namespace Win -Name Input -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, int dx, int dy, uint data, System.UIntPtr extra);
'@
foreach ($key in $Keys) { [Win.Input]::keybd_event($key, 0, 0, [UIntPtr]::Zero) }
if ($Keys.Count) { Start-Sleep -Milliseconds $HoldMs }
[array]::Reverse($Keys)
foreach ($key in $Keys) { [Win.Input]::keybd_event($key, 0, 2, [UIntPtr]::Zero) }
for ($i = 0; $i -lt $Move; $i += 10) {
  [Win.Input]::mouse_event(1, 10, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 10
}
