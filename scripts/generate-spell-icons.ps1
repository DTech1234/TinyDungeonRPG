param(
  [string]$OutDir = "e:\estudos\PWAGame\src\assets\iso\icons",
  [string]$PreviewOut = "C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17\scratch\contact_sheet_spell_icons.png"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

public static class SpellIconArtist
{
    private static Color Hex(string h, int a = 255)
    {
        int v = Convert.ToInt32(h.TrimStart('#'), 16);
        return Color.FromArgb(a, (v >> 16) & 255, (v >> 8) & 255, v & 255);
    }

    private static Bitmap MakeCanvas(Action<Graphics> drawHiRes)
    {
        // Draw at 128x128 for crisp sub-pixel shapes, then downsample cleanly to 64x64
        using (Bitmap hi = new Bitmap(128, 128, PixelFormat.Format32bppArgb))
        {
            using (Graphics g = Graphics.FromImage(hi))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);
                drawHiRes(g);
            }
            Bitmap final = new Bitmap(64, 64, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(final))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(hi, 0, 0, 64, 64);
            }
            return final;
        }
    }

    private static void DrawBackdrop(Graphics g, Color top, Color bottom, Color glow, float gx = 64, float gy = 64, float gr = 68)
    {
        using (LinearGradientBrush bg = new LinearGradientBrush(new Point(0, 0), new Point(0, 128), top, bottom))
            g.FillRectangle(bg, 0, 0, 128, 128);

        using (GraphicsPath gp = new GraphicsPath())
        {
            gp.AddEllipse(gx - gr, gy - gr, gr * 2, gr * 2);
            using (PathGradientBrush pgb = new PathGradientBrush(gp))
            {
                pgb.CenterColor = glow;
                pgb.SurroundColors = new Color[] { Color.FromArgb(0, glow) };
                g.FillEllipse(pgb, gx - gr, gy - gr, gr * 2, gr * 2);
            }
        }
    }

    private static void DrawSparkle(Graphics g, float x, float y, float r, Color c)
    {
        using (SolidBrush br = new SolidBrush(c))
        {
            PointF[] pts = {
                new PointF(x, y - r), new PointF(x + r * 0.25f, y - r * 0.25f),
                new PointF(x + r, y), new PointF(x + r * 0.25f, y + r * 0.25f),
                new PointF(x, y + r), new PointF(x - r * 0.25f, y + r * 0.25f),
                new PointF(x - r, y), new PointF(x - r * 0.25f, y - r * 0.25f)
            };
            g.FillPolygon(br, pts);
        }
    }

    private static void DrawKiteShield(Graphics g, float cx, float cy, float scale, float angleDeg)
    {
        GraphicsState st = g.Save();
        g.TranslateTransform(cx, cy);
        g.RotateTransform(angleDeg);
        g.ScaleTransform(scale, scale);

        PointF[] outer = {
            new PointF(0, -34),
            new PointF(26, -24),
            new PointF(22, 10),
            new PointF(0, 36),
            new PointF(-22, 10),
            new PointF(-26, -24)
        };
        PointF[] inner = {
            new PointF(0, -27),
            new PointF(19, -19),
            new PointF(16, 7),
            new PointF(0, 28),
            new PointF(-16, 7),
            new PointF(-19, -19)
        };

        // Dark outline
        using (Pen outline = new Pen(Hex("#141826"), 8) { LineJoin = LineJoin.Round })
            g.DrawPolygon(outline, outer);

        // Golden rim
        using (LinearGradientBrush rim = new LinearGradientBrush(new Point(-26, -34), new Point(26, 36), Hex("#fff09c"), Hex("#b57618")))
            g.FillPolygon(rim, outer);

        // Royal blue enamel body
        using (LinearGradientBrush body = new LinearGradientBrush(new Point(-20, -28), new Point(20, 28), Hex("#4a8cff"), Hex("#173680")))
            g.FillPolygon(body, inner);

        // Specular bevel on left half
        PointF[] sheen = { new PointF(0, -27), new PointF(-19, -19), new PointF(-16, 7), new PointF(0, 28) };
        using (SolidBrush sb = new SolidBrush(Color.FromArgb(45, 220, 245, 255)))
            g.FillPolygon(sb, sheen);

        // Golden Paladin Cross emblem (matches our Paladin sprite shield!)
        using (SolidBrush gold = new SolidBrush(Hex("#ffe47a")))
        using (Pen goldOut = new Pen(Hex("#19223a"), 2.5f) { LineJoin = LineJoin.Round })
        {
            PointF[] cross = {
                new PointF(0, -18), new PointF(4, -6), new PointF(13, -3),
                new PointF(4, 1), new PointF(0, 19), new PointF(-4, 1),
                new PointF(-13, -3), new PointF(-4, -6)
            };
            g.DrawPolygon(goldOut, cross);
            g.FillPolygon(gold, cross);
        }

        // Top highlight glint
        using (Pen glint = new Pen(Color.FromArgb(200, 255, 255, 240), 2.5f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            g.DrawLine(glint, -17, -21, 0, -28);

        g.Restore(st);
    }

    // Q: CHARGE - blazing kite shield surging forward with golden-cyan comet streaks & winged energy
    public static Bitmap RenderCharge()
    {
        return MakeCanvas(g =>
        {
            DrawBackdrop(g, Hex("#102247"), Hex("#091124"), Color.FromArgb(170, 90, 195, 255), 76, 62, 68);

            // Dynamic motion speed streaks diagonally from bottom-left to top-right
            using (Pen trail1 = new Pen(Color.FromArgb(140, 255, 215, 95), 9) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            using (Pen trail2 = new Pen(Color.FromArgb(180, 120, 220, 255), 6) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            using (Pen trail3 = new Pen(Color.FromArgb(220, 255, 250, 220), 4) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            {
                g.DrawLine(trail1, 10, 98, 72, 54);
                g.DrawLine(trail2, 16, 114, 82, 72);
                g.DrawLine(trail2, 8, 76, 64, 38);
                g.DrawLine(trail3, 20, 94, 68, 60);
            }

            // Golden wing accent behind shield
            PointF[] wing = {
                new PointF(50, 48), new PointF(18, 24), new PointF(34, 48),
                new PointF(14, 46), new PointF(36, 62), new PointF(20, 66), new PointF(54, 72)
            };
            using (Pen wp = new Pen(Hex("#161a2a"), 5) { LineJoin = LineJoin.Round })
            using (LinearGradientBrush wb = new LinearGradientBrush(new Point(14, 24), new Point(56, 72), Hex("#fff6c4"), Hex("#e59d28")))
            {
                g.DrawPolygon(wp, wing);
                g.FillPolygon(wb, wing);
            }

            // Forward-tilted Paladin Shield
            DrawKiteShield(g, 78, 62, 1.05f, 16);

            // Bright impact chevron wave in front of shield
            using (Pen wave = new Pen(Color.FromArgb(220, 255, 245, 190), 4.5f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            {
                g.DrawArc(wave, 64, 18, 52, 84, -55, 110);
            }
            DrawSparkle(g, 108, 32, 10, Hex("#fffbe0"));
            DrawSparkle(g, 34, 98, 7, Hex("#8ee5ff"));
            DrawSparkle(g, 102, 92, 6, Hex("#ffd866"));
        });
    }

    // W: SHIELD WALL - sacred faceted Aegis barrier dome enclosing the Paladin's royal-blue kite shield
    public static Bitmap RenderShieldWall()
    {
        return MakeCanvas(g =>
        {
            DrawBackdrop(g, Hex("#102854"), Hex("#08142b"), Color.FromArgb(185, 80, 185, 255), 64, 64, 66);

            // Outer glowing crystalline barrier ring
            using (Pen outerGlow = new Pen(Color.FromArgb(120, 90, 210, 255), 11))
                g.DrawEllipse(outerGlow, 14, 14, 100, 100);
            using (Pen outerRing = new Pen(Color.FromArgb(235, 255, 235, 150), 3.5f))
                g.DrawEllipse(outerRing, 14, 14, 100, 100);

            // Translucent faceted hexagon lattice
            PointF[] hex = new PointF[6];
            for (int i = 0; i < 6; i++)
            {
                double a = (i * Math.PI / 3.0) - Math.PI / 6.0;
                hex[i] = new PointF(64 + (float)Math.Cos(a) * 44, 64 + (float)Math.Sin(a) * 44);
            }
            using (SolidBrush fillHex = new SolidBrush(Color.FromArgb(55, 130, 225, 255)))
            using (Pen hexPen = new Pen(Color.FromArgb(165, 180, 240, 255), 2.5f))
            {
                g.FillPolygon(fillHex, hex);
                g.DrawPolygon(hexPen, hex);
            }

            // Central Royal Kite Shield
            DrawKiteShield(g, 64, 66, 1.02f, 0);

            // Specular curved dome arc highlight
            using (Pen shine = new Pen(Color.FromArgb(225, 255, 255, 245), 4) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                g.DrawArc(shine, 18, 18, 92, 92, 200, 62);

            DrawSparkle(g, 28, 28, 10, Hex("#ffffff"));
            DrawSparkle(g, 102, 96, 8, Hex("#ffe27a"));
        });
    }

    // E: CLEAVE - twin radiant sweeping silver-and-gold blade arcs spiraling around a gleaming sword
    public static Bitmap RenderCleave()
    {
        return MakeCanvas(g =>
        {
            DrawBackdrop(g, Hex("#20183d"), Hex("#0d0b1e"), Color.FromArgb(165, 255, 180, 75), 64, 64, 68);

            // Outer blazing gold-white crescent slash
            using (GraphicsPath arc1 = new GraphicsPath())
            {
                arc1.AddArc(12, 16, 104, 96, -155, 185);
                arc1.AddArc(28, 30, 72, 68, 30, -185);
                arc1.CloseFigure();
                using (LinearGradientBrush b1 = new LinearGradientBrush(new Point(12, 16), new Point(116, 112), Hex("#fffbe6"), Hex("#ff9a2e")))
                    g.FillPath(b1, arc1);
                using (Pen p1 = new Pen(Color.FromArgb(200, 255, 255, 255), 2.5f))
                    g.DrawArc(p1, 13, 17, 102, 94, -145, 165);
            }

            // Counter-sweep silver-cyan crescent slash underneath
            using (GraphicsPath arc2 = new GraphicsPath())
            {
                arc2.AddArc(16, 20, 96, 88, 25, 165);
                arc2.AddArc(32, 34, 64, 60, 190, -165);
                arc2.CloseFigure();
                using (LinearGradientBrush b2 = new LinearGradientBrush(new Point(16, 108), new Point(112, 20), Hex("#7fd4ff"), Hex("#ffffff")))
                    g.FillPath(b2, arc2);
            }

            // Heroic diagonal silver broadsword with golden crossguard cutting through the center
            GraphicsState st = g.Save();
            g.TranslateTransform(64, 64);
            g.RotateTransform(-42);

            PointF[] blade = { new PointF(0, -44), new PointF(9, -30), new PointF(7, 16), new PointF(-7, 16), new PointF(-9, -30) };
            using (Pen outPen = new Pen(Hex("#141826"), 6) { LineJoin = LineJoin.Round })
            using (LinearGradientBrush bladeFill = new LinearGradientBrush(new Point(-9, -44), new Point(9, 16), Hex("#ffffff"), Hex("#7da6d8")))
            {
                g.DrawPolygon(outPen, blade);
                g.FillPolygon(bladeFill, blade);
            }
            // Fuller ridge
            using (Pen ridge = new Pen(Hex("#d8ecff"), 2))
                g.DrawLine(ridge, 0, -34, 0, 12);
            // Golden crossguard & pommel
            using (Pen outPen = new Pen(Hex("#141826"), 5) { LineJoin = LineJoin.Round })
            using (SolidBrush gold = new SolidBrush(Hex("#ffd65a")))
            using (SolidBrush grip = new SolidBrush(Hex("#23479c")))
            {
                g.DrawRectangle(outPen, -16, 14, 32, 7);
                g.FillRectangle(gold, -16, 14, 32, 7);
                g.DrawRectangle(outPen, -4, 21, 8, 14);
                g.FillRectangle(grip, -4, 21, 8, 14);
                g.DrawEllipse(outPen, -7, 33, 14, 12);
                g.FillEllipse(gold, -7, 33, 14, 12);
            }
            g.Restore(st);

            DrawSparkle(g, 96, 28, 11, Hex("#fffbe0"));
            DrawSparkle(g, 28, 96, 9, Hex("#9de4ff"));
            DrawSparkle(g, 64, 64, 7, Hex("#ffffff"));
        });
    }

    // R: CONSECRATION - golden skyfall beam descending onto a sacred glowing isometric rune circle
    public static Bitmap RenderConsecration()
    {
        return MakeCanvas(g =>
        {
            DrawBackdrop(g, Hex("#2e2212"), Hex("#140d18"), Color.FromArgb(200, 255, 205, 85), 64, 76, 72);

            // Sacred golden isometric ground circle at bottom
            using (Pen gGlow = new Pen(Color.FromArgb(140, 255, 195, 60), 9))
                g.DrawEllipse(gGlow, 14, 76, 100, 36);
            using (SolidBrush gFill = new SolidBrush(Color.FromArgb(95, 255, 225, 115)))
                g.FillEllipse(gFill, 14, 76, 100, 36);
            using (Pen gRing = new Pen(Hex("#fff0a8"), 3))
            {
                g.DrawEllipse(gRing, 14, 76, 100, 36);
                g.DrawEllipse(gRing, 28, 82, 72, 24);
            }

            // Blazing vertical pillar of holy sunlight
            using (LinearGradientBrush outerBeam = new LinearGradientBrush(new Point(32, 0), new Point(96, 0), Color.FromArgb(0, 255, 215, 90), Color.FromArgb(0, 255, 215, 90)))
            {
                ColorBlend cb = new ColorBlend();
                cb.Colors = new Color[] {
                    Color.FromArgb(0, 255, 205, 80),
                    Color.FromArgb(170, 255, 215, 95),
                    Color.FromArgb(245, 255, 252, 225),
                    Color.FromArgb(170, 255, 215, 95),
                    Color.FromArgb(0, 255, 205, 80)
                };
                cb.Positions = new float[] { 0f, 0.28f, 0.5f, 0.72f, 1f };
                outerBeam.InterpolationColors = cb;
                g.FillRectangle(outerBeam, 30, 0, 68, 94);
            }

            // Radiant Sun / Sacred Cross Emblem suspended inside the beam
            PointF[] star = {
                new PointF(64, 24), new PointF(71, 46), new PointF(92, 52),
                new PointF(71, 58), new PointF(64, 84), new PointF(57, 58),
                new PointF(36, 52), new PointF(57, 46)
            };
            using (Pen outline = new Pen(Hex("#804b0e"), 5) { LineJoin = LineJoin.Round })
            using (LinearGradientBrush fill = new LinearGradientBrush(new Point(64, 24), new Point(64, 84), Hex("#ffffff"), Hex("#ffc845")))
            {
                g.DrawPolygon(outline, star);
                g.FillPolygon(fill, star);
            }

            // Rising golden pixel-spark motes
            DrawSparkle(g, 28, 42, 9, Hex("#fff7cc"));
            DrawSparkle(g, 100, 34, 10, Hex("#ffe078"));
            DrawSparkle(g, 36, 74, 7, Hex("#ffffff"));
            DrawSparkle(g, 94, 72, 7, Hex("#ffd25a"));
        });
    }

    public static void BuildPreview(string[] paths, string outPath)
    {
        using (Bitmap sheet = new Bitmap(paths.Length * 110 + 20, 130, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(sheet))
        {
            g.Clear(Hex("#141926"));
            g.InterpolationMode = InterpolationMode.NearestNeighbor;
            using (Font f = new Font("Consolas", 9, FontStyle.Bold))
            using (Brush tb = new SolidBrush(Hex("#f5e6c8")))
            using (Pen gold = new Pen(Hex("#d4a843"), 3))
            {
                for (int i = 0; i < paths.Length; i++)
                {
                    int x = 20 + i * 110;
                    int y = 16;
                    using (Bitmap img = new Bitmap(paths[i]))
                        g.DrawImage(img, x, y, 84, 84);
                    g.DrawRectangle(gold, x, y, 84, 84);
                    g.DrawString(Path.GetFileNameWithoutExtension(paths[i]), f, tb, x - 4, y + 90);
                }
            }
            Directory.CreateDirectory(Path.GetDirectoryName(outPath));
            sheet.Save(outPath, ImageFormat.Png);
        }
    }
}
"@

$q = Join-Path $OutDir "skill_paladin_q.png"
$w = Join-Path $OutDir "skill_paladin_w.png"
$e = Join-Path $OutDir "skill_paladin_e.png"
$r = Join-Path $OutDir "skill_paladin_r.png"

[SpellIconArtist]::RenderCharge().Save($q, [System.Drawing.Imaging.ImageFormat]::Png)
[SpellIconArtist]::RenderShieldWall().Save($w, [System.Drawing.Imaging.ImageFormat]::Png)
[SpellIconArtist]::RenderCleave().Save($e, [System.Drawing.Imaging.ImageFormat]::Png)
[SpellIconArtist]::RenderConsecration().Save($r, [System.Drawing.Imaging.ImageFormat]::Png)
[SpellIconArtist]::BuildPreview(@($q, $w, $e, $r), $PreviewOut)

Write-Host "Generated 4 Paladin 64x64 spell icons and preview at $PreviewOut"
