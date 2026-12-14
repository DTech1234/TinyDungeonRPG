param(
  [string]$ArtifactDir = "C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17",
  [string]$OutDir = "e:\estudos\PWAGame\src\assets\iso"
)

$ErrorActionPreference = "Stop"

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class IsoSlicer
{
    private static bool IsStrongMagenta(byte r, byte g, byte b)
    {
        return r > 185 && b > 185 && g < 115 && (r - g) > 85 && (b - g) > 85;
    }

    private static bool IsFloodMagenta(byte r, byte g, byte b)
    {
        // Catches magenta + JPEG compression halo around pure #FF00FF
        int mg = (r + b) / 2 - g;
        return mg > 58 && r > 135 && b > 135 && g < 155;
    }

    private static bool IsEdgeFringe(byte r, byte g, byte b)
    {
        int mg = (r + b) / 2 - g;
        return mg > 36 && r > 105 && b > 105;
    }

    public static Bitmap RemoveMagenta(Bitmap src)
    {
        int w = src.Width;
        int h = src.Height;
        Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (Graphics gr = Graphics.FromImage(dst))
        {
            gr.DrawImage(src, 0, 0, w, h);
        }

        BitmapData data = dst.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        int byteCount = Math.Abs(data.Stride) * h;
        byte[] px = new byte[byteCount];
        Marshal.Copy(data.Scan0, px, 0, byteCount);
        int stride = data.Stride;

        bool[] bg = new bool[w * h];
        Queue<int> q = new Queue<int>();

        Action<int, int> trySeed = (x, y) =>
        {
            int idx = y * w + x;
            if (bg[idx]) return;
            int off = y * stride + x * 4;
            byte b = px[off], g = px[off + 1], r = px[off + 2];
            if (IsFloodMagenta(r, g, b))
            {
                bg[idx] = true;
                q.Enqueue(idx);
            }
        };

        for (int x = 0; x < w; x++) { trySeed(x, 0); trySeed(x, h - 1); }
        for (int y = 0; y < h; y++) { trySeed(0, y); trySeed(w - 1, y); }

        int[] dx = { 1, -1, 0, 0 };
        int[] dy = { 0, 0, 1, -1 };

        while (q.Count > 0)
        {
            int cur = q.Dequeue();
            int cx = cur % w;
            int cy = cur / w;
            for (int d = 0; d < 4; d++)
            {
                int nx = cx + dx[d];
                int ny = cy + dy[d];
                if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                int nidx = ny * w + nx;
                if (bg[nidx]) continue;
                int off = ny * stride + nx * 4;
                byte b = px[off], g = px[off + 1], r = px[off + 2];
                if (IsFloodMagenta(r, g, b))
                {
                    bg[nidx] = true;
                    q.Enqueue(nidx);
                }
            }
        }

        // Also knock out strong enclosed magenta holes (between legs, arches, spider legs)
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                int idx = y * w + x;
                if (bg[idx]) continue;
                int off = y * stride + x * 4;
                byte b = px[off], g = px[off + 1], r = px[off + 2];
                if (IsStrongMagenta(r, g, b))
                {
                    bg[idx] = true;
                    q.Enqueue(idx);
                }
            }
        }
        // Expand enclosed holes slightly into their immediate JPEG magenta halo
        while (q.Count > 0)
        {
            int cur = q.Dequeue();
            int cx = cur % w;
            int cy = cur / w;
            for (int d = 0; d < 4; d++)
            {
                int nx = cx + dx[d];
                int ny = cy + dy[d];
                if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                int nidx = ny * w + nx;
                if (bg[nidx]) continue;
                int off = ny * stride + nx * 4;
                byte b = px[off], g = px[off + 1], r = px[off + 2];
                if (IsFloodMagenta(r, g, b))
                {
                    bg[nidx] = true;
                    q.Enqueue(nidx);
                }
            }
        }

        // Apply transparency
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                if (bg[y * w + x])
                {
                    int off = y * stride + x * 4;
                    px[off] = 0; px[off + 1] = 0; px[off + 2] = 0; px[off + 3] = 0;
                }
            }
        }

        // Two passes of edge halo cleanup & magenta despill on perimeter pixels
        for (int pass = 0; pass < 2; pass++)
        {
            List<int> toClear = new List<int>();
            for (int y = 1; y < h - 1; y++)
            {
                for (int x = 1; x < w - 1; x++)
                {
                    int idx = y * w + x;
                    if (bg[idx]) continue;
                    bool nearBg = bg[idx - 1] || bg[idx + 1] || bg[idx - w] || bg[idx + w];
                    if (!nearBg) continue;
                    int off = y * stride + x * 4;
                    byte b = px[off], g = px[off + 1], r = px[off + 2];
                    if (IsEdgeFringe(r, g, b))
                    {
                        int lum = (r + g + b) / 3;
                        if (lum > 110 || pass == 0 && ((r + b) / 2 - g) > 48)
                        {
                            toClear.Add(idx);
                        }
                        else
                        {
                            // Despill dark outline pixels so they stay crisp #181a28 instead of purple-pink
                            byte avg = (byte)Math.Min((int)g, 36);
                            px[off] = (byte)Math.Min((int)b, avg + 18);
                            px[off + 1] = avg;
                            px[off + 2] = (byte)Math.Min((int)r, avg + 10);
                        }
                    }
                }
            }
            foreach (int idx in toClear)
            {
                bg[idx] = true;
                int x = idx % w;
                int y = idx / w;
                int off = y * stride + x * 4;
                px[off] = 0; px[off + 1] = 0; px[off + 2] = 0; px[off + 3] = 0;
            }
        }

        Marshal.Copy(px, 0, data.Scan0, byteCount);
        dst.UnlockBits(data);
        return dst;
    }

    public static Rectangle FindContentBounds(Bitmap bmp)
    {
        int w = bmp.Width, h = bmp.Height;
        BitmapData data = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        int byteCount = Math.Abs(data.Stride) * h;
        byte[] px = new byte[byteCount];
        Marshal.Copy(data.Scan0, px, 0, byteCount);
        int stride = data.Stride;
        bmp.UnlockBits(data);

        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                byte a = px[y * stride + x * 4 + 3];
                if (a > 24)
                {
                    if (x < minX) minX = x;
                    if (y < minY) minY = y;
                    if (x > maxX) maxX = x;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX < minX) return new Rectangle(0, 0, 1, 1);
        return new Rectangle(minX, minY, maxX - minX + 1, maxY - minY + 1);
    }

    public static Bitmap ResizeKeepAspectBottomCenter(Bitmap src, Rectangle bounds, int targetW, int targetH, int padX, int padBottom)
    {
        Bitmap outBmp = new Bitmap(targetW, targetH, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(outBmp))
        {
            g.Clear(Color.Transparent);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.SmoothingMode = SmoothingMode.HighQuality;

            float availW = targetW - padX * 2;
            float availH = targetH - padBottom - 2;
            float scale = Math.Min(availW / bounds.Width, availH / bounds.Height);
            int dw = Math.Max(1, (int)Math.Round(bounds.Width * scale));
            int dh = Math.Max(1, (int)Math.Round(bounds.Height * scale));
            int dx = (targetW - dw) / 2;
            int dy = targetH - padBottom - dh;
            g.DrawImage(src, new Rectangle(dx, dy, dw, dh), bounds, GraphicsUnit.Pixel);
        }
        return outBmp;
    }

    public static Bitmap ResizeTrimmed(Bitmap src, Rectangle bounds, int maxW, int maxH)
    {
        float scale = Math.Min((float)maxW / bounds.Width, (float)maxH / bounds.Height);
        int dw = Math.Max(1, (int)Math.Round(bounds.Width * scale));
        int dh = Math.Max(1, (int)Math.Round(bounds.Height * scale));
        Bitmap outBmp = new Bitmap(dw, dh, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(outBmp))
        {
            g.Clear(Color.Transparent);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.DrawImage(src, new Rectangle(0, 0, dw, dh), bounds, GraphicsUnit.Pixel);
        }
        return outBmp;
    }

    public static void SliceGridProps(string srcPath, int rows, int cols, string[] outPaths, int maxW, int maxH)
    {
        using (Bitmap sheet = new Bitmap(srcPath))
        {
            int cw = sheet.Width / cols;
            int ch = sheet.Height / rows;
            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < cols; c++)
                {
                    int idx = r * cols + c;
                    if (idx >= outPaths.Length || string.IsNullOrEmpty(outPaths[idx])) continue;
                    Rectangle cellRect = new Rectangle(c * cw, r * ch, cw, ch);
                    using (Bitmap cell = sheet.Clone(cellRect, PixelFormat.Format32bppArgb))
                    using (Bitmap keyed = RemoveMagenta(cell))
                    {
                        Rectangle b = FindContentBounds(keyed);
                        using (Bitmap final = ResizeTrimmed(keyed, b, maxW, maxH))
                        {
                            Directory.CreateDirectory(Path.GetDirectoryName(outPaths[idx]));
                            final.Save(outPaths[idx], ImageFormat.Png);
                        }
                    }
                }
            }
        }
    }

    public static void SliceAnimRow(string srcPath, int rows, int cols, int rowIndex, string[] outPaths, int targetW, int targetH)
    {
        using (Bitmap sheet = new Bitmap(srcPath))
        {
            int cw = sheet.Width / cols;
            int ch = sheet.Height / rows;
            Bitmap[] keyedCells = new Bitmap[cols];
            Rectangle[] bounds = new Rectangle[cols];
            int maxBW = 1, maxBH = 1;

            for (int c = 0; c < cols; c++)
            {
                Rectangle cellRect = new Rectangle(c * cw, rowIndex * ch, cw, ch);
                using (Bitmap cell = sheet.Clone(cellRect, PixelFormat.Format32bppArgb))
                {
                    keyedCells[c] = RemoveMagenta(cell);
                    bounds[c] = FindContentBounds(keyedCells[c]);
                    if (bounds[c].Width > maxBW) maxBW = bounds[c].Width;
                    if (bounds[c].Height > maxBH) maxBH = bounds[c].Height;
                }
            }

            // Use ONE shared scale across all frames in the row so the character never grows/shrinks between frames!
            float scale = Math.Min((targetW - 8f) / maxBW, (targetH - 8f) / maxBH);

            for (int c = 0; c < cols; c++)
            {
                if (c >= outPaths.Length || string.IsNullOrEmpty(outPaths[c])) { keyedCells[c].Dispose(); continue; }
                using (Bitmap outBmp = new Bitmap(targetW, targetH, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(outBmp))
                    {
                        g.Clear(Color.Transparent);
                        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                        int dw = Math.Max(1, (int)Math.Round(bounds[c].Width * scale));
                        int dh = Math.Max(1, (int)Math.Round(bounds[c].Height * scale));
                        int dx = (targetW - dw) / 2;
                        int dy = targetH - 4 - dh;
                        g.DrawImage(keyedCells[c], new Rectangle(dx, dy, dw, dh), bounds[c], GraphicsUnit.Pixel);
                    }
                    Directory.CreateDirectory(Path.GetDirectoryName(outPaths[c]));
                    outBmp.Save(outPaths[c], ImageFormat.Png);
                }
                keyedCells[c].Dispose();
            }
        }
    }

    public static void SliceMultiRowCharacter(string srcPath, int rows, int cols, string[] outPaths, int targetW, int targetH)
    {
        // Shared scale across ALL rows of the character (idle + run + combat) so hero size never shifts!
        using (Bitmap sheet = new Bitmap(srcPath))
        {
            int cw = sheet.Width / cols;
            int ch = sheet.Height / rows;
            int total = rows * cols;
            Bitmap[] keyed = new Bitmap[total];
            Rectangle[] bounds = new Rectangle[total];
            int maxBW = 1, maxBH = 1;

            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < cols; c++)
                {
                    int idx = r * cols + c;
                    Rectangle cellRect = new Rectangle(c * cw, r * ch, cw, ch);
                    using (Bitmap cell = sheet.Clone(cellRect, PixelFormat.Format32bppArgb))
                    {
                        keyed[idx] = RemoveMagenta(cell);
                        bounds[idx] = FindContentBounds(keyed[idx]);
                        // Normalize height against idle/run rows (rows 0-1) so wide sword-swing doesn't shrink idle!
                        if (r <= 1)
                        {
                            if (bounds[idx].Width > maxBW) maxBW = bounds[idx].Width;
                            if (bounds[idx].Height > maxBH) maxBH = bounds[idx].Height;
                        }
                    }
                }
            }

            float scale = Math.Min((targetW * 0.78f) / maxBW, (targetH * 0.84f) / maxBH);

            for (int i = 0; i < total; i++)
            {
                if (i >= outPaths.Length || string.IsNullOrEmpty(outPaths[i])) { keyed[i].Dispose(); continue; }
                using (Bitmap outBmp = new Bitmap(targetW, targetH, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(outBmp))
                    {
                        g.Clear(Color.Transparent);
                        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                        int dw = Math.Max(1, (int)Math.Round(bounds[i].Width * scale));
                        int dh = Math.Max(1, (int)Math.Round(bounds[i].Height * scale));
                        // Clamp if wide combat swing exceeds canvas width
                        if (dw > targetW - 4)
                        {
                            float s2 = (float)(targetW - 4) / dw;
                            dw = targetW - 4;
                            dh = Math.Max(1, (int)Math.Round(dh * s2));
                        }
                        if (dh > targetH - 6)
                        {
                            float s2 = (float)(targetH - 6) / dh;
                            dh = targetH - 6;
                            dw = Math.Max(1, (int)Math.Round(dw * s2));
                        }
                        int dx = (targetW - dw) / 2;
                        int dy = targetH - 4 - dh;
                        g.DrawImage(keyed[i], new Rectangle(dx, dy, dw, dh), bounds[i], GraphicsUnit.Pixel);
                    }
                    Directory.CreateDirectory(Path.GetDirectoryName(outPaths[i]));
                    outBmp.Save(outPaths[i], ImageFormat.Png);
                }
                keyed[i].Dispose();
            }
        }
    }

    public static void CutIsoDiamond(string srcPath, Rectangle srcRegion, string outPath, int outW, int outH)
    {
        using (Bitmap src = new Bitmap(srcPath))
        using (Bitmap cropped = new Bitmap(outW, outH, PixelFormat.Format32bppArgb))
        {
            using (Graphics g = Graphics.FromImage(cropped))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(src, new Rectangle(0, 0, outW, outH), srcRegion, GraphicsUnit.Pixel);
            }

            BitmapData data = cropped.LockBits(new Rectangle(0, 0, outW, outH), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
            int byteCount = Math.Abs(data.Stride) * outH;
            byte[] px = new byte[byteCount];
            Marshal.Copy(data.Scan0, px, 0, byteCount);
            int stride = data.Stride;

            float hw = outW / 2.0f;
            float hh = outH / 2.0f;
            for (int y = 0; y < outH; y++)
            {
                for (int x = 0; x < outW; x++)
                {
                    float nx = Math.Abs((x + 0.5f) - hw) / hw;
                    float ny = Math.Abs((y + 0.5f) - hh) / hh;
                    float d = nx + ny;
                    if (d > 1.015f)
                    {
                        int off = y * stride + x * 4;
                        px[off] = 0; px[off + 1] = 0; px[off + 2] = 0; px[off + 3] = 0;
                    }
                }
            }
            Marshal.Copy(px, 0, data.Scan0, byteCount);
            cropped.UnlockBits(data);
            Directory.CreateDirectory(Path.GetDirectoryName(outPath));
            cropped.Save(outPath, ImageFormat.Png);
        }
    }

    public static void BuildContactSheet(string[] pngPaths, string outPath, int cols, int cellSize)
    {
        int rows = (pngPaths.Length + cols - 1) / cols;
        using (Bitmap sheet = new Bitmap(cols * cellSize, rows * cellSize, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(sheet))
        {
            // Dark checkerboard so we immediately spot any transparency defects or magenta halos
            for (int y = 0; y < sheet.Height; y += 16)
            {
                for (int x = 0; x < sheet.Width; x += 16)
                {
                    bool dark = ((x / 16 + y / 16) % 2) == 0;
                    using (Brush br = new SolidBrush(dark ? Color.FromArgb(255, 34, 42, 48) : Color.FromArgb(255, 44, 54, 62)))
                        g.FillRectangle(br, x, y, 16, 16);
                }
            }
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            using (Pen border = new Pen(Color.FromArgb(80, 255, 255, 255), 1))
            using (Font font = new Font("Consolas", 9, FontStyle.Bold))
            using (Brush textBr = new SolidBrush(Color.FromArgb(230, 240, 248, 255)))
            {
                for (int i = 0; i < pngPaths.Length; i++)
                {
                    if (!File.Exists(pngPaths[i])) continue;
                    int r = i / cols;
                    int c = i % cols;
                    int cx = c * cellSize;
                    int cy = r * cellSize;
                    g.DrawRectangle(border, cx, cy, cellSize - 1, cellSize - 1);
                    using (Bitmap img = new Bitmap(pngPaths[i]))
                    {
                        float s = Math.Min((cellSize - 16f) / img.Width, (cellSize - 26f) / img.Height);
                        int dw = (int)(img.Width * s);
                        int dh = (int)(img.Height * s);
                        g.DrawImage(img, cx + (cellSize - dw) / 2, cy + 4 + (cellSize - 24 - dh) / 2, dw, dh);
                    }
                    string label = Path.GetFileNameWithoutExtension(pngPaths[i]);
                    g.DrawString(label, font, textBr, cx + 4, cy + cellSize - 16);
                }
            }
            Directory.CreateDirectory(Path.GetDirectoryName(outPath));
            sheet.Save(outPath, ImageFormat.Png);
        }
    }
}
"@

function Find-Raw($prefix) {
  $match = Get-ChildItem -Path $ArtifactDir -Filter "$prefix*.jpg" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $match) { throw "Missing generated image matching $prefix*.jpg in $ArtifactDir" }
  return $match.FullName
}

$groundPath  = Find-Raw "raw_plains_ground"
$propsPath   = Find-Raw "raw_plains_props"
$gatesPath   = Find-Raw "raw_plains_gates"
$paladinPath = Find-Raw "raw_hero_paladin_v2"
$act1Path    = Find-Raw "raw_enemies_act1"
$act2Path    = Find-Raw "raw_enemies_act2"

Write-Host "Slicing ground diamonds from $groundPath..."
$gBmp = New-Object System.Drawing.Bitmap($groundPath)
$gw = $gBmp.Width; $gh = $gBmp.Height
$gBmp.Dispose()
$qw = [int]($gw / 2); $qh = [int]($gh / 2)
# Sample crisp 2:1 regions inside each quadrant (keeping away from quadrant seam by 16px)
$sampleW = [int]($qw * 0.72)
$sampleH = [int]($sampleW / 2)
$padX = [int](($qw - $sampleW) / 2)
$padY = [int](($qh - $sampleH) / 2)

$x0 = $padX
$y0 = $padY
$x1 = $qw + $padX
$y1 = $qh + $padY
$x3 = $padX + 24
$y3 = [int]($qh * 0.55)

[IsoSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($x0, $y0, $sampleW, $sampleH)), "$OutDir\plains\floor_0.png", 192, 96)
[IsoSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($x1, $y0, $sampleW, $sampleH)), "$OutDir\plains\floor_1.png", 192, 96)
[IsoSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($x0, $y1, $sampleW, $sampleH)), "$OutDir\plains\floor_2.png", 192, 96)
[IsoSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($x3, $y3, $sampleW, $sampleH)), "$OutDir\plains\floor_3.png", 192, 96)
[IsoSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($x1, $y1, $sampleW, $sampleH)), "$OutDir\plains\path.png", 192, 96)

Write-Host "Slicing Plains props..."
[IsoSlicer]::SliceGridProps($propsPath, 3, 4, @(
  "$OutDir\plains\wall_tree.png",
  "$OutDir\plains\wall_ruin.png",
  "$OutDir\plains\wall_hedge.png",
  "$OutDir\plains\column.png",
  "$OutDir\plains\crate.png",
  "$OutDir\props\chest_closed.png",
  "$OutDir\props\chest_open.png",
  "$OutDir\plains\fountain.png",
  "$OutDir\plains\stairs.png",
  "$OutDir\props\spike_f0.png",
  "$OutDir\props\spike_f1.png",
  "$OutDir\props\spike_f2.png"
), 192, 192)
# Reuse f2 as f3 (fully extended) so 4-frame trap cycle stays intact
Copy-Item "$OutDir\props\spike_f2.png" "$OutDir\props\spike_f3.png" -Force

Write-Host "Slicing gates & banners..."
[IsoSlicer]::SliceGridProps($gatesPath, 2, 3, @(
  "$OutDir\props\gate_closed.png",
  "$OutDir\props\gate_open.png",
  "$OutDir\props\banner_yellow.png",
  "$OutDir\props\banner_red.png",
  "$OutDir\plains\decal_flowers.png",
  "$OutDir\plains\decal_rocks.png"
), 192, 192)

Write-Host "Slicing Paladin animations..."
[IsoSlicer]::SliceMultiRowCharacter($paladinPath, 3, 4, @(
  "$OutDir\heroes\paladin_idle_f0.png",
  "$OutDir\heroes\paladin_idle_f1.png",
  "$OutDir\heroes\paladin_idle_f2.png",
  "$OutDir\heroes\paladin_idle_f3.png",
  "$OutDir\heroes\paladin_run_f0.png",
  "$OutDir\heroes\paladin_run_f1.png",
  "$OutDir\heroes\paladin_run_f2.png",
  "$OutDir\heroes\paladin_run_f3.png",
  "$OutDir\heroes\paladin_hit_f0.png",
  "$OutDir\heroes\paladin_attack_f0.png",
  "$OutDir\heroes\paladin_guard_f0.png",
  "$OutDir\heroes\paladin_victory_f0.png"
), 128, 128)

Write-Host "Slicing Act 1 enemies..."
$act1Names = @("slime", "goblin", "bat", "demon")
for ($r = 0; $r -lt 4; $r++) {
  $n = $act1Names[$r]
  [IsoSlicer]::SliceAnimRow($act1Path, 4, 4, $r, @(
    "$OutDir\enemies\${n}_idle_f0.png",
    "$OutDir\enemies\${n}_idle_f1.png",
    "$OutDir\enemies\${n}_run_f0.png",
    "$OutDir\enemies\${n}_run_f1.png"
  ), 128, 128)
}

Write-Host "Slicing Act 2 enemies & Demon Lord boss..."
$act2Names = @("spider", "ghost", "wizard", "boss_demon")
for ($r = 0; $r -lt 4; $r++) {
  $n = $act2Names[$r]
  $sz = if ($n -eq "boss_demon") { 192 } else { 128 }
  [IsoSlicer]::SliceAnimRow($act2Path, 4, 4, $r, @(
    "$OutDir\enemies\${n}_idle_f0.png",
    "$OutDir\enemies\${n}_idle_f1.png",
    "$OutDir\enemies\${n}_run_f0.png",
    "$OutDir\enemies\${n}_run_f1.png"
  ), $sz, $sz)
}

Write-Host "Building visual verification contact sheet..."
$previewList = @(
  "$OutDir\plains\floor_0.png",
  "$OutDir\plains\floor_1.png",
  "$OutDir\plains\floor_2.png",
  "$OutDir\plains\path.png",
  "$OutDir\plains\wall_tree.png",
  "$OutDir\plains\wall_ruin.png",
  "$OutDir\plains\wall_hedge.png",
  "$OutDir\plains\column.png",
  "$OutDir\plains\crate.png",
  "$OutDir\props\chest_closed.png",
  "$OutDir\props\chest_open.png",
  "$OutDir\plains\fountain.png",
  "$OutDir\plains\stairs.png",
  "$OutDir\props\spike_f0.png",
  "$OutDir\props\spike_f1.png",
  "$OutDir\props\spike_f2.png",
  "$OutDir\props\gate_closed.png",
  "$OutDir\props\gate_open.png",
  "$OutDir\props\banner_yellow.png",
  "$OutDir\props\banner_red.png",
  "$OutDir\plains\decal_flowers.png",
  "$OutDir\plains\decal_rocks.png",
  "$OutDir\heroes\paladin_idle_f0.png",
  "$OutDir\heroes\paladin_run_f1.png",
  "$OutDir\heroes\paladin_attack_f0.png",
  "$OutDir\heroes\paladin_guard_f0.png",
  "$OutDir\enemies\slime_idle_f0.png",
  "$OutDir\enemies\slime_run_f0.png",
  "$OutDir\enemies\goblin_idle_f0.png",
  "$OutDir\enemies\goblin_run_f0.png",
  "$OutDir\enemies\bat_idle_f0.png",
  "$OutDir\enemies\demon_idle_f0.png",
  "$OutDir\enemies\spider_idle_f0.png",
  "$OutDir\enemies\ghost_idle_f0.png",
  "$OutDir\enemies\wizard_idle_f0.png",
  "$OutDir\enemies\boss_demon_idle_f0.png"
)
$contactPath = Join-Path $ArtifactDir "scratch\contact_sheet_phase_a.png"
[IsoSlicer]::BuildContactSheet($previewList, $contactPath, 6, 150)
Write-Host "Done! Contact sheet saved to $contactPath"
