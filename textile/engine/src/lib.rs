//! Three independently regulated thermal nodes sharing a finite energy store.
//! SI units, except °C, Wh and power controller duty (a fraction).
use std::cell::RefCell;

#[derive(Copy, Clone)]
struct Pad {
    area: f64,
    length: f64,
    ohms_per_m: f64,
}
include!("pads.rs");

const ZONES: [Pad; 3] = [CHEST, CHEST, BACK];
const VOLTS: f64 = 7.4;
const PACK: f64 = 37.;
const LINER: f64 = 30.;
const K_IN: f64 = 5.8;
const K_OUT: f64 = 4.8;
const K_LOSS: f64 = K_IN + K_OUT;
const C: f64 = 920.; // lumped areal heat capacity, J/(m² K)
const GAIN: f64 = 42.; // proportional control, W/(m² K)
const N: usize = 22;

impl Pad {
    fn ohms(self) -> f64 {
        self.length * self.ohms_per_m
    }
    fn maximum(self) -> f64 {
        VOLTS * VOLTS / self.ohms()
    }
    fn limit(self) -> f64 {
        self.maximum() / self.area
    }
}

/// Relax toward a constant equilibrium for a finite interval.
fn relax(start: f64, equilibrium: f64, k: f64, dt: f64) -> f64 {
    start + (equilibrium - start) * (-(-k * dt / C).exp_m1())
}

/// Integrate C T' = q - K_LOSS (T - sink), where q is capped feedback.
/// Returns the new temperature and electrical work per square metre in J/m².
/// At fixed input a saturated trajectory can enter regulation only once.
fn advance(mut temp: f64, mut dt: f64, target: f64, sink: f64, limit: f64) -> (f64, f64) {
    if dt == 0. {
        return (temp, 0.);
    }
    if limit == 0. {
        return (relax(temp, sink, K_LOSS, dt), 0.);
    }
    let base = K_LOSS * (target - sink);
    let demand = base + GAIN * (target - temp);
    let mut work = 0.;
    if demand < 0. || demand > limit {
        let q = demand.clamp(0., limit);
        let eq = sink + q / K_LOSS;
        let threshold = target + (base - q) / GAIN;
        let end = relax(temp, eq, K_LOSS, dt);
        if (end - threshold) * (temp - threshold) >= 0. {
            return (end, q * dt);
        }
        let elapsed = (-C / K_LOSS * ((threshold - eq) / (temp - eq)).ln()).clamp(0., dt);
        temp = threshold;
        work = q * elapsed;
        dt -= elapsed;
    }
    let end = relax(temp, target, K_LOSS + GAIN, dt);
    // Integrate the exponential control error over the remaining interval.
    work += base * dt + GAIN * C * (end - temp) / (K_LOSS + GAIN);
    (end, work.max(0.))
}

#[derive(Clone)]
pub struct Vest {
    temps: [f64; 3],
    energy: f64, // J
    time: f64,
    output: [f64; N],
}
impl Default for Vest {
    fn default() -> Self {
        Self {
            temps: [32., 32., 33.],
            energy: PACK * 3600.,
            time: 0.,
            output: [0.; N],
        }
    }
}

impl Vest {
    /// Advance one sample. A zero interval updates derived readings instantly.
    pub fn step(
        &mut self,
        dt: f64,
        target: f64,
        ambient: f64,
        enabled: bool,
        broken: u32,
    ) -> &[f64; N] {
        let sink = (K_IN * LINER + K_OUT * ambient) / K_LOSS;
        let enabled_zone = |i: usize| enabled && broken & (1 << i) == 0;
        let sim = |duration: f64| {
            let mut temps = self.temps;
            let mut work = 0.;
            for (i, pad) in ZONES.iter().enumerate() {
                let limit = if enabled_zone(i) && self.energy > 0. {
                    pad.limit()
                } else {
                    0.
                };
                let (t, j) = advance(self.temps[i], duration, target, sink, limit);
                temps[i] = t;
                work += j * pad.area;
            }
            (temps, work)
        };
        let (mut temps, cost) = sim(dt);
        if cost >= self.energy && self.energy > 0. {
            // Locate pack exhaustion jointly across all branches, then let
            // all three panels coast passively over the residual interval.
            let (mut low, mut high) = (0., dt);
            for _ in 0..42 {
                let mid = (low + high) * 0.5;
                if sim(mid).1 < self.energy {
                    low = mid;
                } else {
                    high = mid;
                }
            }
            temps = sim(low).0.map(|t| relax(t, sink, K_LOSS, dt - low));
        }
        self.energy = (self.energy - cost).max(0.);
        self.temps = temps;
        self.time += dt;
        let a = &mut self.output;
        for (i, pad) in ZONES.iter().enumerate() {
            let demand = K_LOSS * (target - sink) + GAIN * (target - temps[i]);
            let duty = if self.energy > 0. && enabled_zone(i) {
                (demand / pad.limit()).clamp(0., 1.)
            } else {
                0.
            };
            a[i] = temps[i];
            a[3 + i] = duty * pad.maximum();
            a[6 + i] = duty;
            a[9 + i] = pad.maximum();
            a[12 + i] = (pad.area * 1e6).round() / 100.;
            a[15 + i] = pad.ohms();
        }
        a[18] = self.energy / 3600.;
        a[19] = self.time;
        a[20] = PACK;
        a[21] = VOLTS;
        a
    }
}

thread_local! {static DEVICE:RefCell<Vest>=RefCell::new(Vest::default());}

#[no_mangle]
pub extern "C" fn reset() {
    DEVICE.with(|v| *v.borrow_mut() = Vest::default())
}

#[no_mangle]
pub extern "C" fn step(
    dt: f64,
    target: f64,
    ambient: f64,
    enabled: u32,
    broken: u32,
) -> *const f64 {
    if !dt.is_finite() || !target.is_finite() || !ambient.is_finite() {
        return std::ptr::null();
    }
    DEVICE.with(|v| {
        v.borrow_mut()
            .step(
                dt.clamp(0., 20.),
                target.clamp(28., 42.),
                ambient.clamp(-15., 20.),
                enabled != 0,
                broken,
            )
            .as_ptr()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn warm_start_and_settle() {
        let mut vest = Vest::default();
        let mut last = vest.temps;
        for _ in 0..400 {
            let signals = vest.step(1., 36., -5., true, 0);
            for i in 0..3 {
                assert!(signals[i] >= last[i] && signals[i] <= 36.);
                last[i] = signals[i];
            }
        }
        assert!(last.iter().all(|t| (t - 36.).abs() < 1e-7));
        assert!((vest.output[3] - 4.44672).abs() < 1e-7);
        assert!((vest.output[5] - 7.4112).abs() < 1e-7);
    }
    #[test]
    fn fault_is_local_and_repair_restores_heat() {
        for i in 0..3 {
            let mut vest = Vest::default();
            let mut control = Vest::default();
            let before = vest.temps;
            let instant = vest.step(0., 36., -5., true, 1 << i);
            assert_eq!(instant[3 + i], 0.);
            assert_eq!(instant[18], PACK);
            assert_eq!(before, vest.temps);
            let result = vest.step(20., 36., -5., true, 1 << i);
            let normal = control.step(20., 36., -5., true, 0);
            let cold = result[i];
            assert!(cold < before[i]);
            assert_eq!(result[(i + 1) % 3], normal[(i + 1) % 3]);
            assert!(vest.step(10., 36., -5., true, 0)[i] > cold);
        }
    }
    #[test]
    fn integration_matches_fine_steps() {
        for target in [28., 36., 42.] {
            for ambient in [-15., -5., 20.] {
                let mut big = Vest::default();
                let mut fine = Vest::default();
                for _ in 0..5 {
                    big.step(20., target, ambient, true, 0);
                    for _ in 0..1200 {
                        fine.step(1. / 60., target, ambient, true, 0);
                    }
                    for (a, b) in big.output.iter().zip(fine.output) {
                        assert!((a - b).abs() < 1e-7);
                    }
                }
            }
        }
    }
    #[test]
    fn depletion_mid_step_and_idle() {
        let mut v = Vest {
            energy: 30.,
            ..Vest::default()
        };
        let mut reference = v.clone();
        v.step(20., 36., -5., true, 0);
        for _ in 0..200 {
            reference.step(0.1, 36., -5., true, 0);
        }
        assert_eq!(v.energy, 0.);
        assert!(v.output[3..9].iter().all(|&x| x == 0.));
        for (x, y) in v.temps.iter().zip(reference.temps) {
            assert!((x - y).abs() < 1e-8);
        }
        let mut off = Vest::default();
        off.step(20., 36., -5., false, 0);
        assert_eq!(off.energy, PACK * 3600.);
        assert!(off.temps[0] < 32.);
    }
    #[test]
    fn saturated_energy_and_passive_limit() {
        let mut v = Vest::default();
        let nominal = ZONES.map(Pad::maximum).iter().sum::<f64>();
        v.step(1., 42., -15., true, 0);
        assert!((PACK * 3600. - v.energy - nominal).abs() < 1e-8);
        let before = v.energy;
        for _ in 0..150 {
            v.step(20., 42., -15., true, 7);
        }
        let passive = (K_IN * LINER - 15. * K_OUT) / K_LOSS;
        assert!(v.temps.iter().all(|t| (t - passive).abs() < 1e-8));
        assert_eq!(v.energy, before);
    }
    #[test]
    fn cold_weather_can_saturate_the_back_pad() {
        let mut v = Vest::default();
        for _ in 0..100 {
            v.step(20., 42., -15., true, 0);
        }
        assert!(v.temps[2] < 41.);
        assert_eq!(v.output[8], 1.);
        assert!((v.temps[0] - 42.).abs() < 1e-8);
    }
}
