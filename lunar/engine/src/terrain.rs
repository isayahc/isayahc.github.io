//! The surface is a periodic grid shared by the solver and the render mesh.
pub const CELLS: usize = 192;
pub const STRIDE: f64 = 1.5;
pub const LENGTH: f64 = 32.0 * STRIDE;
const PITCH: f64 = LENGTH / CELLS as f64;

pub struct Terrain(pub Vec<f32>);

fn mix(a: f64, b: f64, t: f64) -> f64 {
    a + (b - a) * t
}
fn noise(field: &[f32], x: f64, y: f64, period: i32) -> f64 {
    let ix = x.floor() as i32;
    let iy = y.floor() as i32;
    let smooth = |t: f64| t * t * (3. - 2. * t);
    let n =
        |a: i32, b: i32| field[((a & (period - 1)) + ((b & (period - 1)) << 8)) as usize] as f64;
    let fx = smooth(x - x.floor());
    mix(
        mix(n(ix, iy), n(ix + 1, iy), fx),
        mix(n(ix, iy + 1), n(ix + 1, iy + 1), fx),
        smooth(y - y.floor()),
    )
}

impl Terrain {
    /// Build a seeded relief in meters with matching first and last rows.
    pub fn new() -> Self {
        let mut seed = 27183u32;
        let field: Vec<f32> = (0..65536)
            .map(|_| {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                (f64::from(seed) / 2147483648. - 1.) as f32
            })
            .collect();
        let mut grid = Vec::with_capacity((CELLS + 1).pow(2));
        for row in 0..=CELLS {
            let z = row as f64 * PITCH - LENGTH * 0.5;
            let t = z / LENGTH;
            for col in 0..=CELLS {
                let x = col as f64 * PITCH - LENGTH * 0.5;
                let shoulder = ((x.abs() - 3.36) / 7.).clamp(0., 1.);
                let y = (0.136 + shoulder * 0.66) * noise(&field, x * 0.43 + 8., t * 16., 16)
                    + (0.062 + shoulder * 0.22) * noise(&field, x * 0.82, t * 32., 32)
                    + 0.034 * noise(&field, 2. * x + 15., t * 128., 128)
                    + 0.014 * noise(&field, x * 4., t * 256., 256);
                grid.push(y as f32);
            }
        }
        Self(grid)
    }
    /// Interpolate the same pair of triangles as the visible quad, including across the seam.
    pub fn height(&self, x: f64, z: f64) -> f64 {
        let fx = ((x + LENGTH / 2.) / PITCH).clamp(0., CELLS as f64);
        let fz = (z + LENGTH / 2.) / PITCH;
        let col = (fx.floor() as usize).min(CELLS - 1);
        let row = fz.floor().rem_euclid(CELLS as f64) as usize;
        let a = fx - col as f64;
        let b = fz - fz.floor();
        let i = row * (CELLS + 1) + col;
        let [p, q, r, s] = [i, i + 1, i + CELLS + 1, i + CELLS + 2].map(|j| f64::from(self.0[j]));
        if a + b < 1. {
            p + (q - p) * a + (r - p) * b
        } else {
            s + (r - s) * (1. - a) + (q - s) * (1. - b)
        }
    }
}
