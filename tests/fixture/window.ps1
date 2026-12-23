# A small native window for testing the helper. It reports what happens to it on stdout.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace Win -Name Dpi -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(System.IntPtr v);'
[void][Win.Dpi]::SetProcessDpiAwarenessContext([IntPtr]-4)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
function Say($text) { [Console]::Out.WriteLine($text); [Console]::Out.Flush() }
$form = New-Object Windows.Forms.Form -Property @{ Text = 'Link test window'; Width = 640; Height = 520; StartPosition = 'Manual'; Left = 200; Top = 200; TopMost = $true }
$notes = New-Object Windows.Forms.TextBox -Property @{ AccessibleName = 'Notes'; Left = 20; Top = 20; Width = 400 }
$secret = New-Object Windows.Forms.TextBox -Property @{ AccessibleName = 'Secret'; Left = 20; Top = 60; Width = 400; UseSystemPasswordChar = $true }
$back = New-Object Windows.Forms.Button -Property @{ Text = 'Back'; Left = 20; Top = 100; Width = 120; Height = 36 }
$send = New-Object Windows.Forms.Button -Property @{ Text = 'Send'; Left = 160; Top = 100; Width = 120; Height = 36 }
$list = New-Object Windows.Forms.ListBox -Property @{ AccessibleName = 'Rows'; Left = 20; Top = 150; Width = 400; Height = 200 }
1..200 | ForEach-Object { [void]$list.Items.Add("Row $_") }
$notes.Add_TextChanged({ Say "notes:$($notes.Text)" })
$secret.Add_TextChanged({ Say "secret:$($secret.Text.Length)" })
$back.Add_Click({ Say 'clicked:Back' })
$send.Add_Click({ Say 'clicked:Send' })
$timer = New-Object Windows.Forms.Timer -Property @{ Interval = 100 }
$script:top = 0
$timer.Add_Tick({ if ($list.TopIndex -ne $script:top) { $script:top = $list.TopIndex; Say "top:$($script:top)" } })
$form.Controls.AddRange(@($notes, $secret, $back, $send, $list))
# Node starts this script hidden, and Windows applies that to the first window, so show it again.
$form.Add_Shown({ $timer.Start(); $form.Hide(); $form.Show(); $form.Activate(); if (-not $script:shown) { $script:shown = $true; Say 'ready' } })
[Windows.Forms.Application]::Run($form)
