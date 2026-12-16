<#
  OVR-Abzug fuer NBA 2K14 (nur lesen, schreibt nie in das Spiel).
  Kopiert das Programmabbild von nba2k14.exe aus dem Speicher (entpackter Code + Daten),
  damit die OVR-Formel offline ausgelesen werden kann. Ergebnis: exe-abbild.bin im selben Ordner.
  Voraussetzung: NBA 2K14 laeuft (Hauptmenue reicht).
#>
param([string]$Prozess = 'nba2k14')
$ErrorActionPreference = 'Stop'
$cs = @"
using System; using System.IO; using System.Runtime.InteropServices;
public static class OA {
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool b, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr h, IntPtr addr, byte[] buf, IntPtr size, out IntPtr read);
  [DllImport("kernel32.dll")] static extern IntPtr VirtualQueryEx(IntPtr h, IntPtr addr, out MBI m, IntPtr len);
  [StructLayout(LayoutKind.Sequential)] public struct MBI { public IntPtr BaseAddress; public IntPtr AllocationBase; public uint AllocationProtect; public IntPtr RegionSize; public uint State; public uint Protect; public uint Type; }
  public static string Take(int pid, string file, long from, long to) {
    IntPtr h = OpenProcess(0x0410, false, pid); if (h == IntPtr.Zero) return "Kein Lesezugriff";
    long addr = from, total = 0; int regs = 0, fail = 0;
    using (var w = new BinaryWriter(File.Create(file))) {
      while (addr < to) {
        MBI m; if (VirtualQueryEx(h, new IntPtr(addr), out m, new IntPtr(Marshal.SizeOf(typeof(MBI)))) == IntPtr.Zero) break;
        long size = m.RegionSize.ToInt64(), bas = m.BaseAddress.ToInt64(); if (size <= 0) break;
        bool ok = m.State == 0x1000 && (m.Protect & 0x01) == 0 && (m.Protect & 0x100) == 0;
        if (ok) {
          long s = Math.Max(bas, from), e = Math.Min(bas + size, to);
          for (long p = s; p < e; p += 0x1000) {
            var buf = new byte[0x1000]; IntPtr rd;
            if (ReadProcessMemory(h, new IntPtr(p), buf, new IntPtr(0x1000), out rd) && rd.ToInt64() == 0x1000) { w.Write(p); w.Write(0x1000); w.Write(buf); total += 0x1000; } else fail++;
          }
          regs++;
        }
        addr = bas + size;
      }
    }
    CloseHandle(h);
    return string.Format("{0:N1} MB aus {1} Bereichen gelesen, {2} Seiten nicht lesbar", total / 1048576.0, regs, fail);
  }
}
"@
Add-Type -TypeDefinition $cs
$p = Get-Process $Prozess -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $p) { Write-Host "NBA 2K14 laeuft nicht. Bitte zuerst das Spiel starten (Hauptmenue reicht)." -ForegroundColor Yellow; exit 1 }
$out = Join-Path $PSScriptRoot 'exe-abbild.bin'
$r = [OA]::Take($p.Id, $out, 0x00400000, 0x02200000)
Write-Host "Fertig: $r" -ForegroundColor Green
Write-Host "Datei: $out"
