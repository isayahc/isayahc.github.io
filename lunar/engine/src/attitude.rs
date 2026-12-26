//! Body axes are right, up and aft. Positive pilot commands turn right,
//! raise the nose and roll right. Attitude has no global horizon or pitch stop.
use super::Point;
use std::f64::consts::PI;

fn cross([x, y, z]: Point, [a, b, c]: Point) -> Point {
    [y * c - z * b, z * a - x * c, x * b - y * a]
}
fn sum(a: Point, b: Point) -> Point {
    std::array::from_fn(|i| a[i] + b[i])
}
fn rotate([x, y, z, w]: [f64; 4], v: Point) -> Point {
    let axis = [x, y, z];
    let twice = cross(axis, v).map(|n| 2. * n);
    sum(sum(v, twice.map(|n| n * w)), cross(axis, twice))
}

pub struct Attitude {
    pub q: [f64; 4],
    pub rate: Point,
    pub torque: Point,
    pending: Point,
}
impl Default for Attitude {
    fn default() -> Self {
        Self {
            q: [0., 0., 0., 1.],
            rate: [0.; 3],
            torque: [0.; 3],
            pending: [0.; 3],
        }
    }
}
impl Attitude {
    pub fn world(&self, [x, y, f]: Point) -> Point {
        rotate(self.q, [x, y, -f])
    }
    pub fn local(&self, p: Point) -> Point {
        let [a, b, c, w] = self.q;
        let [x, y, z] = rotate([-a, -b, -c, w], p);
        [x, y, -z]
    }
    /// Accumulate relative mouse / swipe travel once per display frame.
    pub fn steer(&mut self, turn: [f64; 2]) {
        for (s, delta) in self.pending.iter_mut().zip(turn) {
            *s = (*s + delta).clamp(-PI * 2., PI * 2.);
        }
    }
    /// Rate-limited control jets brake angular motion at the requested attitude.
    /// Translation stays in the world frame throughout a turn.
    pub fn step(&mut self, dt: f64, keys: Point, brake: bool, mass: f64, lever: f64) -> f64 {
        let mut delta = [0.; 3];
        let mut force = 0.;
        for (i, d) in delta.iter_mut().enumerate() {
            let inertia = mass * [1.86, 1.25, 2.16][i];
            let arm = if i == 1 { super::POD_Z } else { lever };
            let limit = 38. * 180. / mass;
            let e = &mut self.pending[i];
            *e = if brake {
                0.
            } else {
                (*e + keys[i] * dt * [1.97, 1.8, 2.08][i]).clamp(-2. * PI, 2. * PI)
            };
            let request = e.signum() * (e.abs() * 28.).min((1.38 * limit * e.abs()).sqrt()).min(5.);
            let before = self.rate[i];
            let change = (request - before).clamp(-limit * dt, limit * dt);
            self.rate[i] += change;
            *d = (before + self.rate[i]) * 0.5 * dt;
            *e -= *d;
            if brake || (e.abs() < 1e-9 && self.rate[i].abs() < 1e-7) {
                *e = 0.;
            }
            self.torque[i] = change / (dt * limit);
            force += inertia * change.abs() / (dt * arm);
        }
        let [yaw, pitch, roll] = delta;
        let v = [pitch, -yaw, -roll];
        let angle = (yaw * yaw + pitch * pitch + roll * roll).sqrt();
        if angle > 0. {
            let (s, c) = (angle * 0.5).sin_cos();
            let axis = v.map(|n| n * s / angle);
            let [x, y, z, w] = self.q;
            let [a, b, h] = axis;
            let r = sum(
                sum([x * c, y * c, z * c], axis.map(|n| n * w)),
                cross([x, y, z], axis),
            );
            let q = [r[0], r[1], r[2], w * c - x * a - y * b - z * h];
            let m = q.iter().map(|n| n * n).sum::<f64>().sqrt();
            self.q = q.map(|n| n / m);
        }
        force
    }
    /// The CAD assembly points along +Z, the pilot looks along -Z.
    /// Convert the three physical axes to FormaRust's intrinsic XYZ rotation.
    pub fn frame_angles(&self) -> Point {
        let r = self.world([-1., 0., 0.]);
        let u = self.world([0., 1., 0.]);
        let f = self.world([0., 0., 1.]);
        let y = f[0].clamp(-1., 1.).asin();
        if f[0].abs() < 1. - 1e-12 {
            [(-f[1]).atan2(f[2]), y, (-u[0]).atan2(r[0])]
        } else {
            [u[2].atan2(u[1]), y, 0.]
        }
    }
}
