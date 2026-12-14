# word-to-pdf.ps1: open every .docx in a folder in Word and write a PDF beside it, for the layout check.
#
# Windows PowerShell 5.1. Plain ASCII, so any code page reads it.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\wordcheck\word-to-pdf.ps1 `
#       -InputFolder out\wordcheck [-OutputFolder out\wordcheck\pdfs] [-TimeoutSeconds 120]
#
# What it does, and what it never does:
#   * It starts its OWN hidden Word with New-Object -ComObject Word.Application, ONCE for the whole folder, and quits
#     that one and only that one. It never attaches to a Word the person has open, never reads one and never closes
#     one. One Word for every file is what keeps a hidden copy from being left behind for each file: the Close and the
#     Quit take their argument by reference ([ref]), so Word is told to save nothing in the form Word itself expects,
#     and the copy this script started is then ended by its process id.
#   * Macros are off for the files it opens (AutomationSecurity 3), alerts are off (DisplayAlerts 0), and each
#     document is opened read only and closed without saving. No option of Word is changed and nothing is written
#     except the PDF.
#   * The PDF is written with Word's own PDF export, so the page breaks, the fonts and the spacing are Word's.
#   * Every file has a time limit. Word is identified as a process this script started, by the ids there were before
#     it started and by the time it started, and a separate small PowerShell process kills that process alone if the
#     limit passes. The person's Word is never killed: a process that has a window, or that was there before this
#     script started, is never chosen. At the end the script stops that same process id, and only if it is still
#     running, still without a window and still one this script started.
#   * On any failure it says which file failed, in plain words, and exits with 1. At the end it says how many files
#     were written.
#
#   * Word writes about 80 MB of diagnostic logs for every start, in %LOCALAPPDATA%\Temp\Diagnostics\WINWORD. When
#     the Word of the run has ended, the log files made during the run, and only those, are deleted. If the person has
#     Word open before, during or after the run, no log is deleted and the script says so.
#   * If Word is already open, the script does not start: close Word, or run it later.
#   * Run it ONCE for each release, on the whole folder. Every other check of a .docx reads its XML and needs no Word.
#
# This script is not run by the agent that wrote it: the person runs it on Windows, where Word is installed.

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$InputFolder,
    [string]$OutputFolder = '',
    [int]$TimeoutSeconds = 120,
    # Internal: convert one file and stop. Used by a person who wants one PDF while testing.
    [string]$OneFile = '',
    [string]$OnePdf = ''
)

$ErrorActionPreference = 'Stop'

# Word's own constants, written out, so no assembly has to be loaded.
$wdFormatPdf = 17
$wdDoNotSaveChangesValue = 0
$msoAutomationSecurityForceDisable = 3

function Get-WordIds {
    # Every WINWORD process that is running now, or nothing.
    $ids = @()
    foreach ($process in @(Get-Process -Name WINWORD -ErrorAction SilentlyContinue)) {
        $ids += $process.Id
    }
    return $ids
}

function Get-LogFiles {
    # Word's own diagnostic logs that are there now. No folder means no logs.
    $folder = Join-Path $env:LOCALAPPDATA 'Temp\Diagnostics\WINWORD'
    if (-not (Test-Path -LiteralPath $folder)) { return @() }
    return @(Get-ChildItem -LiteralPath $folder -Recurse -File -ErrorAction SilentlyContinue)
}

function Test-OtherWord([int]$OwnId) {
    # True when a Word is running that is not the one of this run.
    foreach ($id in @(Get-WordIds)) {
        if ($id -ne $OwnId) { return $true }
    }
    return $false
}

function Remove-OwnLogs([string[]]$LogsBefore, [datetime]$Since, [bool]$OtherSeen) {
    # Delete the logs this run made, and nothing else: files that were not there before and were created during the
    # run. A Word that is running, or that was seen during the run, may own some of them: then every file stays.
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        if (@(Get-WordIds).Count -eq 0) { break }
        Start-Sleep -Milliseconds 500
    }
    if ($OtherSeen -or @(Get-WordIds).Count -gt 0) {
        Write-Host 'word-to-pdf: note: a Word that is not of this run was open, so no log file was deleted'
        return
    }
    $until = Get-Date
    $count = 0
    $bytes = 0
    $kept = 0
    foreach ($log in @(Get-LogFiles)) {
        if ($LogsBefore -contains $log.FullName) { continue }
        if ($log.CreationTime -lt $Since -or $log.CreationTime -gt $until) { continue }
        $size = $log.Length
        try {
            Remove-Item -LiteralPath $log.FullName -Force -ErrorAction Stop
            $count = $count + 1
            $bytes = $bytes + $size
        }
        catch { $kept = $kept + 1 }
    }
    Write-Host ('word-to-pdf: deleted ' + $count + ' log files of this run, ' + [int]($bytes / 1MB) + ' MB')
    if ($kept -gt 0) { Write-Host ('word-to-pdf: note: ' + $kept + ' log files of this run could not be deleted') }
}

function Find-OwnWord([int[]]$Before, [datetime]$Since) {
    # The Word this script just started: a WINWORD that was not there before, has no window, and started now.
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        foreach ($process in @(Get-Process -Name WINWORD -ErrorAction SilentlyContinue)) {
            if ($Before -contains $process.Id) { continue }
            if ($process.MainWindowHandle -ne 0) { continue }
            $started = $null
            try { $started = $process.StartTime } catch { $started = $null }
            if ($started -ne $null -and $started -lt $Since.AddSeconds(-2)) { continue }
            return $process.Id
        }
        Start-Sleep -Milliseconds 100
    }
    return 0
}

function Test-OwnWord([int]$Id, [int[]]$Before, [datetime]$Since) {
    # True when this id is still the hidden Word this script started: there, not there before, no window, started now.
    if ($Id -le 0) { return $false }
    $process = Get-Process -Id $Id -ErrorAction SilentlyContinue
    if ($process -eq $null) { return $false }
    if ($Before -contains $Id) { return $false }
    if ($process.MainWindowHandle -ne 0) { return $false }
    $started = $null
    try { $started = $process.StartTime } catch { $started = $null }
    if ($started -ne $null -and $started -lt $Since.AddSeconds(-2)) { return $false }
    return $true
}

function Stop-OwnWord([int]$Id, [int[]]$Before, [datetime]$Since) {
    # End the process this script started, by its id, and nothing else. A Word that has a window, or that was there
    # before this script started, is a person's Word: it is left exactly as it is.
    if (Test-OwnWord $Id $Before $Since) {
        try { Stop-Process -Id $Id -Force -ErrorAction SilentlyContinue } catch { }
    }
}

function Start-Watch([int]$WordId) {
    # A separate process, so the clock runs even while a conversion blocks this one. The command is one quoted
    # string: the argument list is joined without quoting, and a command with spaces would be cut. It kills one id.
    if ($WordId -le 0) { return $null }
    $kill = 'Start-Sleep -Seconds ' + $TimeoutSeconds + '; & taskkill /PID ' + $WordId + ' /F | Out-Null'
    $argument = '-NoProfile -NonInteractive -WindowStyle Hidden -Command "' + $kill + '"'
    return Start-Process -FilePath 'powershell.exe' -ArgumentList $argument -WindowStyle Hidden -PassThru
}

function Stop-Watch([object]$Watch) {
    if ($Watch -ne $null) {
        try { Stop-Process -Id $Watch.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
}

function New-OwnWord {
    # The one Word of this run. Hidden, no alerts, and macros off for every file it opens.
    $application = New-Object -ComObject Word.Application
    $application.Visible = $false
    $application.DisplayAlerts = 0
    $application.AutomationSecurity = $msoAutomationSecurityForceDisable
    return $application
}

function Close-Document([object]$Document) {
    # Closed without saving, the argument passed the way Word's own signature asks for it.
    $save = $wdDoNotSaveChangesValue
    try { $Document.Close([ref]$save) } catch { }
}

function Quit-Word([object]$Application) {
    # Quit without saving, and let go of the object. Without the [ref] argument Word is not told what to do with an
    # unsaved document and can stay running with one hidden document open, which is what left a Word per file.
    $save = $wdDoNotSaveChangesValue
    try { $Application.Quit([ref]$save) } catch { }
    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($Application) } catch { }
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}

function Convert-OneFile([object]$Word, [string]$Path, [string]$Pdf) {
    # One file, in the one Word of the run. Returns $true when a PDF was written.
    $document = $null
    try {
        # FileName, ConfirmConversions, ReadOnly, AddToRecentFiles. Read only, and not in the recent files list.
        $document = $Word.Documents.Open($Path, $false, $true, $false)
        # OutputFileName, ExportFormat, OpenAfterExport. Word's own PDF export, with its own settings and nothing
        # changed, and the finished PDF is not opened in front of the person.
        $document.ExportAsFixedFormat($Pdf, $wdFormatPdf, $false)
        Close-Document $document
        try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($document) } catch { }
        $document = $null
        if ((Test-Path -LiteralPath $Pdf) -and ((Get-Item -LiteralPath $Pdf).Length -gt 0)) { return $true }
        throw 'Word wrote no PDF'
    }
    finally {
        if ($document -ne $null) {
            Close-Document $document
            try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($document) } catch { }
        }
    }
}

function Get-Files([string]$Folder) {
    return @(Get-ChildItem -LiteralPath $Folder -Filter '*.docx' -File | Sort-Object Name)
}

# A person's open Word is left alone, and its logs cannot be told apart from ours: do not start beside it.
if (@(Get-WordIds).Count -gt 0) {
    Write-Host 'word-to-pdf: FAILED: Word is open. Close it, or run this later. Nothing was started.'
    exit 1
}
$logsBefore = @(Get-LogFiles | ForEach-Object { $_.FullName })

if ($OneFile -ne '') {
    # One file, its own Word, and nothing else touched: here so a person can try a single file.
    $before = Get-WordIds
    $since = Get-Date
    $word = $null
    $ok = $false
    $wordId = 0
    try {
        $word = New-OwnWord
        $wordId = Find-OwnWord $before $since
        $ok = Convert-OneFile $word $OneFile $OnePdf
    }
    catch {
        Write-Host ('word-to-pdf: FAILED ' + (Split-Path -Leaf $OneFile) + ': ' + $_.Exception.Message)
        $ok = $false
    }
    finally {
        if ($word -ne $null) { Quit-Word $word }
        $other = Test-OtherWord $wordId
        Stop-OwnWord $wordId $before $since
        Remove-OwnLogs $logsBefore $since $other
    }
    if (-not $ok) { exit 1 }
    exit 0
}

if (-not (Test-Path -LiteralPath $InputFolder)) {
    Write-Host ('word-to-pdf: FAILED: the folder ' + $InputFolder + ' is not there.')
    exit 1
}
if ($OutputFolder -eq '') {
    $OutputFolder = Join-Path $InputFolder 'pdfs'
}
if (-not (Test-Path -LiteralPath $OutputFolder)) {
    New-Item -ItemType Directory -Path $OutputFolder | Out-Null
}

$files = Get-Files $InputFolder
if ($files.Count -eq 0) {
    Write-Host ('word-to-pdf: FAILED: there are no .docx files in ' + $InputFolder + '. Run make-samples first.')
    exit 1
}

$written = 0
$failed = 0
$before = Get-WordIds
$since = Get-Date
$wordId = 0
$word = $null
$otherSeen = $false
try {
    # One Word for the whole folder. A folder of a hundred files then opens one Word and ends it once.
    $word = New-OwnWord
    $wordId = Find-OwnWord $before $since
    if ($wordId -gt 0) {
        Write-Host ('word-to-pdf: one hidden Word for all ' + $files.Count + ' files, process ' + $wordId + ', a limit of ' + $TimeoutSeconds + ' seconds for each')
    }
    else {
        Write-Host 'word-to-pdf: note: no time limit for this run, because the Word it uses could not be told apart from another'
    }
    foreach ($file in $files) {
        $pdf = Join-Path $OutputFolder ($file.BaseName + '.pdf')
        Write-Host ('word-to-pdf: ' + $file.Name)
        $watch = Start-Watch $wordId
        try {
            if (Convert-OneFile $word $file.FullName $pdf) {
                $written = $written + 1
            }
            else {
                $failed = $failed + 1
                Write-Host ('word-to-pdf: FAILED ' + $file.Name + ': no PDF was written')
            }
        }
        catch {
            $failed = $failed + 1
            Write-Host ('word-to-pdf: FAILED ' + $file.Name + ': ' + $_.Exception.Message)
            # The time limit may have ended Word: if it did, the rest of the folder cannot be converted in this run.
            if (-not (Test-OwnWord $wordId $before $since)) {
                Write-Host 'word-to-pdf: the Word of this run has ended, so the files after this one were not tried.'
                Write-Host ('word-to-pdf: ' + $written + ' of ' + $files.Count + ' files exported to ' + $OutputFolder + ', ' + $failed + ' failed.')
                Write-Host 'word-to-pdf: the check cannot be trusted while a file is missing: fix the failure above and run it again.'
                exit 1
            }
        }
        finally {
            Stop-Watch $watch
            if (Test-OtherWord $wordId) { $otherSeen = $true }
        }
    }
}
finally {
    if ($word -ne $null) { Quit-Word $word }
    # Word's own Quit ends it; a copy that is still running afterwards, and is the one this run started, is stopped by
    # its id. Nothing else is ever stopped.
    if ($wordId -gt 0) { Stop-OwnWord $wordId $before $since }
    $left = 0
    foreach ($id in (Get-WordIds)) {
        if ($before -contains $id) { continue }
        if (Test-OwnWord $id $before $since) { $left = $left + 1 }
    }
    if ($left -gt 0) {
        Write-Host ('word-to-pdf: note: ' + $left + ' hidden Word of this run is still running and is stopped by its own process id')
    }
    Remove-OwnLogs $logsBefore $since $otherSeen
}

Write-Host ('word-to-pdf: ' + $written + ' of ' + $files.Count + ' files exported to ' + $OutputFolder + ', ' + $failed + ' failed.')
if ($failed -gt 0) {
    Write-Host 'word-to-pdf: the check cannot be trusted while a file is missing: fix the failure above and run it again.'
    exit 1
}
exit 0
