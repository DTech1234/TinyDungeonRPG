param(
  [string]$RootDir = "e:\estudos\PWAGame",
  [string]$OutDir = "e:\estudos\PWAGame\src\assets\iso\icons",
  [string]$ContactOut = "C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17\scratch\contact_sheet_nano_icons.png"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class IconSheetSlicer
{
    private static bool IsStrongMagenta(byte r, byte g, byte b)
    {
        return r > 195 && b > 195 && g < 105 && (r - g) > 100 && (b - g) > 100;
    }

    private static bool IsFloodMagenta(byte r, byte g, byte b)
    {
        int mg = (r + b) / 2 - g;
        return mg > 58 && r > 135 && b > 135 && g < 155;
    }

    private static bool IsEdgeFringe(byte r, byte g, byte b)
    {
        int mg = (r + b) / 2 - g;
        return mg > 38 && r > 108 && b > 108;
    }

    public static Bitmap RemoveMagenta(Bitmap src)
    {
        int w = src.Width, h = src.Height;
        Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (Graphics gr = Graphics.FromImage(dst)) { gr.DrawImage(src, 0, 0, w, h); }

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
            if (IsFloodMagenta(px[off + 2], px[off + 1], px[off]))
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
            int cx = cur % w, cy = cur / w;
            for (int d = 0; d < 4; d++)
            {
                int nx = cx + dx[d], ny = cy + dy[d];
                if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                int nidx = ny * w + nx;
                if (bg[nidx]) continue;
                int off = ny * stride + nx * 4;
                if (IsFloodMagenta(px[off + 2], px[off + 1], px[off]))
                {
                    bg[nidx] = true;
                    q.Enqueue(nidx);
                }
            }
        }

        // Clean interior enclosed magenta holes (e.g. inside bowstring loop, between fingers/boot pairs, helmet visor gaps)
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int idx = y * w + x;
                if (bg[idx]) continue;
                int off = y * stride + x * 4;
                if (IsStrongMagenta(px[off + 2], px[off + 1], px[off]))
                {
                    bg[idx] = true;
                    q.Enqueue(idx);
                }
            }
        while (q.Count > 0)
        {
            int cur = q.Dequeue();
            int cx = cur % w, cy = cur / w;
            for (int d = 0; d < 4; d++)
            {
                int nx = cx + dx[d], ny = cy + dy[d];
                if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                int nidx = ny * w + nx;
                if (bg[nidx]) continue;
                int off = ny * stride + nx * 4;
                if (IsFloodMagenta(px[off + 2], px[off + 1], px[off]))
                {
                    bg[nidx] = true;
                    q.Enqueue(nidx);
                }
            }
        }

        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (bg[y * w + x])
                {
                    int off = y * stride + x * 4;
                    px[off] = 0; px[off + 1] = 0; px[off + 2] = 0; px[off + 3] = 0;
                }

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
                        if (lum > 110 || (pass == 0 && ((r + b) / 2 - g) > 48))
                            toClear.Add(idx);
                        else
                        {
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
                int off = (idx / w) * stride + (idx % w) * 4;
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
            for (int x = 0; x < w; x++)
                if (px[y * stride + x * 4 + 3] > 24)
                {
                    if (x < minX) minX = x;
                    if (y < minY) minY = y;
                    if (x > maxX) maxX = x;
                    if (y > maxY) maxY = y;
                }
        if (maxX < minX) return new Rectangle(0, 0, 1, 1);
        return new Rectangle(minX, minY, maxX - minX + 1, maxY - minY + 1);
    }

    public static void SliceSquareIcons(string srcPath, int rows, int cols, string[] outPaths, int size)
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
                        int pad = 4;
                        float scale = Math.Min((float)(size - pad * 2) / b.Width, (float)(size - pad * 2) / b.Height);
                        int dw = Math.Max(1, (int)Math.Round(b.Width * scale));
                        int dh = Math.Max(1, (int)Math.Round(b.Height * scale));
                        int dx = (size - dw) / 2;
                        int dy = (size - dh) / 2;
                        using (Bitmap final = new Bitmap(size, size, PixelFormat.Format32bppArgb))
                        {
                            using (Graphics g = Graphics.FromImage(final))
                            {
                                g.Clear(Color.Transparent);
                                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                                g.DrawImage(keyed, new Rectangle(dx, dy, dw, dh), b, GraphicsUnit.Pixel);
                            }
                            Directory.CreateDirectory(Path.GetDirectoryName(outPaths[idx]));
                            final.Save(outPaths[idx], ImageFormat.Png);
                        }
                    }
                }
            }
        }
    }

    public static void SliceFullBleedGrid(string srcPath, int rows, int cols, string[] outPaths, int size)
    {
        using (Bitmap sheet = new Bitmap(srcPath))
        {
            int cw = sheet.Width / cols;
            int ch = sheet.Height / rows;
            int inset = 6;
            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < cols; c++)
                {
                    int idx = r * cols + c;
                    if (idx >= outPaths.Length || string.IsNullOrEmpty(outPaths[idx])) continue;
                    Rectangle srcRect = new Rectangle(c * cw + inset, r * ch + inset, cw - inset * 2, ch - inset * 2);
                    using (Bitmap final = new Bitmap(size, size, PixelFormat.Format32bppArgb))
                    {
                        using (Graphics g = Graphics.FromImage(final))
                        {
                            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                            g.DrawImage(sheet, new Rectangle(0, 0, size, size), srcRect, GraphicsUnit.Pixel);
                        }
                        Directory.CreateDirectory(Path.GetDirectoryName(outPaths[idx]));
                        final.Save(outPaths[idx], ImageFormat.Png);
                    }
                }
            }
        }
    }

    public static void BuildContactSheet(string[] pngPaths, string outPath, int cols, int cellSize)
    {
        int rows = (pngPaths.Length + cols - 1) / cols;
        using (Bitmap sheet = new Bitmap(cols * cellSize, rows * cellSize, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(sheet))
        {
            for (int y = 0; y < sheet.Height; y += 16)
                for (int x = 0; x < sheet.Width; x += 16)
                    using (Brush br = new SolidBrush(((x / 16 + y / 16) % 2 == 0) ? Color.FromArgb(255, 24, 30, 42) : Color.FromArgb(255, 32, 40, 54)))
                        g.FillRectangle(br, x, y, 16, 16);

            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            using (Pen border = new Pen(Color.FromArgb(75, 255, 255, 255), 1))
            using (Font font = new Font("Consolas", 7, FontStyle.Bold))
            using (Brush textBr = new SolidBrush(Color.FromArgb(238, 242, 252, 255)))
            {
                for (int i = 0; i < pngPaths.Length; i++)
                {
                    if (!File.Exists(pngPaths[i])) continue;
                    int r = i / cols, c = i % cols;
                    int cx = c * cellSize, cy = r * cellSize;
                    g.DrawRectangle(border, cx, cy, cellSize - 1, cellSize - 1);
                    using (Bitmap img = new Bitmap(pngPaths[i]))
                        g.DrawImage(img, cx + 12, cy + 6, cellSize - 24, cellSize - 24);
                    g.DrawString(Path.GetFileNameWithoutExtension(pngPaths[i]), font, textBr, cx + 3, cy + cellSize - 14);
                }
            }
            Directory.CreateDirectory(Path.GetDirectoryName(outPath));
            sheet.Save(outPath, ImageFormat.Png);
        }
    }
}
"@

$weaponsPath = Join-Path $RootDir "icons_weapons_pickups.png"
$headPath    = Join-Path $RootDir "icons_armor_head_chest.png"
$handsPath   = Join-Path $RootDir "icons_armor_hands_feet.png"
$skillsPath  = Join-Path $RootDir "icons_skills_paladin.png"

Write-Host "1. Slicing 12 Weapons, Potion & Materials Pouch icons..."
$wOuts = @(
  "$OutDir\weapon_paladin_1.png",
  "$OutDir\weapon_paladin_2.png",
  "$OutDir\weapon_paladin_3.png",
  "$OutDir\weapon_paladin_4.png",
  "$OutDir\weapon_paladin_5.png",
  "$OutDir\weapon_paladin_6.png",
  "$OutDir\weapon_paladin_7.png",
  "$OutDir\pickup_potion.png",
  "$OutDir\weapon_mage_1.png",
  "$OutDir\weapon_mage_2.png",
  "$OutDir\weapon_archer_1.png",
  "$OutDir\pickup_materials.png"
)
[IconSheetSlicer]::SliceSquareIcons($weaponsPath, 3, 4, $wOuts, 96)

Write-Host "2. Slicing 6 Helmets & 6 Chest Armor icons..."
$hcOuts = @(
  "$OutDir\armor_helmet_1.png",
  "$OutDir\armor_helmet_2.png",
  "$OutDir\armor_helmet_3.png",
  "$OutDir\armor_helmet_4.png",
  "$OutDir\armor_helmet_5.png",
  "$OutDir\armor_helmet_6.png",
  "$OutDir\armor_chest_1.png",
  "$OutDir\armor_chest_2.png",
  "$OutDir\armor_chest_3.png",
  "$OutDir\armor_chest_4.png",
  "$OutDir\armor_chest_5.png",
  "$OutDir\armor_chest_6.png"
)
[IconSheetSlicer]::SliceSquareIcons($headPath, 3, 4, $hcOuts, 96)

Write-Host "3. Slicing 6 Gloves & 6 Boots icons..."
$hfOuts = @(
  "$OutDir\armor_gloves_1.png",
  "$OutDir\armor_gloves_2.png",
  "$OutDir\armor_gloves_3.png",
  "$OutDir\armor_gloves_4.png",
  "$OutDir\armor_gloves_5.png",
  "$OutDir\armor_gloves_6.png",
  "$OutDir\armor_boots_1.png",
  "$OutDir\armor_boots_2.png",
  "$OutDir\armor_boots_3.png",
  "$OutDir\armor_boots_4.png",
  "$OutDir\armor_boots_5.png",
  "$OutDir\armor_boots_6.png"
)
[IconSheetSlicer]::SliceSquareIcons($handsPath, 3, 4, $hfOuts, 96)

Write-Host "4. Slicing 4 Painted Paladin Skill icons..."
$skOuts = @(
  "$OutDir\skill_paladin_q.png",
  "$OutDir\skill_paladin_w.png",
  "$OutDir\skill_paladin_e.png",
  "$OutDir\skill_paladin_r.png"
)
[IconSheetSlicer]::SliceFullBleedGrid($skillsPath, 2, 2, $skOuts, 128)

Write-Host "5. Building visual verification contact sheet..."
$all = $skOuts + $wOuts + $hcOuts + $hfOuts
[IconSheetSlicer]::BuildContactSheet($all, $ContactOut, 8, 108)
Write-Host "Done! Contact sheet saved to $ContactOut"
