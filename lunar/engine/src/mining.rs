//! MA-07 local lunar flight, in metres, kilograms, radians and seconds.
//! Three translational axes and yaw. Opposed thrusters maintain a level deck.
//! Gravity and absence of aerodynamic braking follow NASA Glenn's Moon reference.
//! Vehicle, fuel, mining and mission parameters describe this fictional vehicle.
use super::{Point, Terrain, PI, POD_X, SKID, TAU};
type Xz = [f64; 2];
const SITES: [[Xz; 4]; 3] = [
    [[0., -9.1], [10., 0.], [-9.8, 0.8], [0., 9.1]],
    [[-8.5, -8.2], [8.7, -8.4], [9.7, 8.1], [-8.7, 8.8]],
    [[-11., 7.8], [11., 8.5], [0., -11.5], [0., 7.1]],
];
const TICK: f64 = 1. / 120.;
const G: f64 = 1.62;
const DRY: f64 = 158.;
const FUEL: f64 = 22.;
const EXHAUST: f64 = 2100.;
const ORE: f64 = 8.;
const MAX_LIFT: f64 = 744.;
const JET: f64 = 240.;
const REACH: f64 = 5.9;
const DOCK: f64 = 6.1;
const ORE_RADIUS: f64 = 3.36;
const BASE_RADIUS: f64 = 4.45;
const DIG: u32 = 162;
const LIMIT: f64 = 15.2;
const GRADE: f64 = 0.24;
pub const ROW: usize = 52;

fn distance(d: Xz) -> f64 {
    d[0].hypot(d[1])
}
fn capped(v: Xz, limit: f64) -> Xz {
    let mag = distance(v);
    if mag > limit {
        v.map(|x| x * limit / mag)
    } else {
        v
    }
}

/// Camera-aligned lateral thrust, independent yaw, lift or assisted altitude.
#[derive(Clone, Copy, Default, Debug)]
pub struct Input {
    pub stick: Xz,
    pub vertical: f64,
    pub yaw: f64,
    pub mine: bool,
    pub brake: bool,
    pub manual: bool,
    pub waypoint: Option<Xz>,
}

pub struct Game {
    pub sites: [Xz; 4],
    done: [u32; 3],
    pub p: Point,
    pub v: Point,
    pub angle: f64,
    spin: f64,
    pub lever: f64,
    pub floor: f64,
    fuel: f64,
    throttle: [f64; 4],
    altitude: f64,
    manual: bool,
    armed: bool,
    elapsed: u32,
    launch: u32,
    loss: u8,
    beam: bool,
    braking: bool,
    safety: bool,
    landed: bool,
    remainder: f64,
    pub values: [f64; ROW],
}

impl Game {
    pub fn new(level: usize) -> Self {
        Self {
            sites: SITES[level % SITES.len()],
            done: [0; 3],
            p: [0., 2.66, 0.],
            v: [0.; 3],
            angle: PI,
            spin: 0.,
            lever: POD_X,
            floor: SKID,
            fuel: FUEL,
            throttle: [(FUEL + DRY) * G, 0., 0., 0.],
            altitude: 2.66,
            manual: false,
            armed: false,
            elapsed: 0,
            launch: 0,
            loss: 0,
            beam: false,
            braking: false,
            safety: false,
            landed: false,
            remainder: 0.,
            values: [0.; ROW],
        }
    }
    fn offset(&self, site: Xz) -> Xz {
        [site[0] - self.p[0], site[1] - self.p[2]]
    }
    fn range(&self, i: usize) -> f64 {
        distance(self.offset(self.sites[i]))
    }
    fn count(&self) -> usize {
        self.done.iter().filter(|&&p| p == DIG).count()
    }
    fn mass(&self) -> f64 {
        DRY + self.fuel + self.count() as f64 * ORE
    }
    fn speed(&self) -> f64 {
        self.v[0].hypot(self.v[2])
    }
    fn stop_distance(&self) -> f64 {
        self.speed().powi(2) * self.mass() / (4. * JET)
    }
    pub fn target(&self) -> usize {
        (0..3)
            .filter(|&i| self.done[i] < DIG)
            .min_by(|&a, &b| self.range(a).total_cmp(&self.range(b)))
            .unwrap_or(3)
    }
    fn surface(&self, field: &Terrain) -> f64 {
        let (s, c) = self.angle.sin_cos();
        let mut high = f64::NEG_INFINITY;
        for x in [-0.94, 0.94] {
            for z in [-0.86, 0.86] {
                high = high.max(
                    field.height(self.p[0] + c * x + s * z, self.p[2] + c * z - s * x) * GRADE,
                );
            }
        }
        high + self.floor
    }
    /// Steer waypoint requests around the closest blocking cylinder. Aim along
    /// its near tangent and limit turn speed to the available centripetal thrust.
    fn guidance(&self, waypoint: Xz, max_a: f64) -> Xz {
        let delta = self.offset(waypoint);
        let d = distance(delta);
        let speed = (1.48 * max_a * d).sqrt().min(4.45);
        let mut goal = capped(delta.map(|x| x * 2.7), speed);
        if d < 0.1 {
            return goal;
        }
        let forward = delta.map(|x| x / d);
        let mut nearest = d;
        for i in 0..4 {
            if i < 3 && self.done[i] == DIG {
                continue;
            }
            let center = self.offset(self.sites[i]);
            let along = forward[0] * center[0] + forward[1] * center[1];
            let cross = forward[0] * center[1] - forward[1] * center[0];
            let r = if i == 3 { BASE_RADIUS } else { ORE_RADIUS } + 0.48;
            if along <= 0. || along >= nearest || cross.abs() >= r {
                continue;
            }
            nearest = along;
            let range = distance(center);
            let normal = center.map(|x| x / range);
            let side = if cross < 0. { 1. } else { -1. };
            let sine = (r / range).min(1.);
            let cosine = (1. - sine * sine).sqrt();
            let turn = (0.82 * max_a * range).sqrt().min(speed);
            goal = [
                turn * (cosine * normal[0] - side * sine * normal[1]),
                turn * (cosine * normal[1] + side * sine * normal[0]),
            ];
        }
        goal
    }

    /// Auto-braking uses the same bounded lateral nozzles as pilot input.
    fn lateral(&mut self, command: Input, lock: bool, mass: f64) -> Xz {
        let velocity = [self.v[0], self.v[2]];
        let max_a = 2. * JET / mass;
        let speed = self.speed();
        let direction = capped(command.stick, 1.);
        let projection = if speed > 0.001 {
            self.stop_distance() / speed
        } else {
            0.
        };
        self.safety = [0, 2].iter().any(|&i| {
            let edge = self.p[i] + self.v[i] * projection;
            edge.abs() > LIMIT - 0.4 && edge * self.v[i] > 0.0001
        });
        self.braking = lock || command.brake || self.safety || self.launch > 0;
        let desired = if self.braking {
            velocity.map(|x| -x / TICK)
        } else if let Some(waypoint) = command.waypoint {
            let goal = self.guidance(waypoint, max_a);
            std::array::from_fn(|i| (goal[i] - velocity[i]) * 5.8)
        } else {
            direction.map(|a| a * max_a)
        };
        let mut request = capped(desired, max_a);
        // Geofence intervention is powered and signalled on the HUD.
        for i in 0..2 {
            let x = self.p[2 * i];
            if x.abs() > LIMIT - 0.4 && x * request[i] > 0. {
                self.safety = true;
                request[i] = 0.;
            }
        }
        request.map(|a| a * mass)
    }

    /// Resolve lift, a lateral pair and a differential fore/aft pair into a force
    /// and torque. A positive value means positive force on the vehicle.
    fn burn(&mut self, input: Input, lock: bool) {
        let mass = self.mass();
        let [fx, fz] = self.lateral(input, lock, mass);
        let (s, c) = self.angle.sin_cos();
        let local_x = c * fx - s * fz;
        let local_z = s * fx + c * fz;
        let inertia = mass * 1.86;
        let spin_goal = if self.braking { 0. } else { input.yaw * 1.42 };
        let torque = ((spin_goal - self.spin) * inertia * 6.).clamp(-640., 640.);
        let left = ((local_z + torque / self.lever) * 0.5).clamp(-JET, JET);
        let right = ((local_z - torque / self.lever) * 0.5).clamp(-JET, JET);
        if input.manual != self.manual {
            self.manual = input.manual;
            self.altitude = self.p[1].clamp(1.08, 5.9);
        }
        let lift = if self.manual {
            MAX_LIFT * input.vertical.max(0.)
        } else {
            self.altitude = (self.altitude + input.vertical * 1.65 * TICK).clamp(1.08, 5.9);
            let correction = 4. * (self.altitude - self.p[1]) - 4. * self.v[1];
            if self.landed && self.altitude <= self.p[1] {
                0.
            } else {
                (mass * (G + correction)).clamp(0., MAX_LIFT)
            }
        };
        let propellant = (lift + local_x.abs() + left.abs() + right.abs()) * TICK / EXHAUST;
        let duty = if propellant > 0. {
            (self.fuel / propellant).min(1.)
        } else {
            1.
        };
        self.fuel = (self.fuel - propellant).max(0.);
        self.throttle = [lift, local_x, left, right].map(|n| n * duty);
        let accel = [
            (c * local_x + s * (left + right)) * duty / mass,
            lift * duty / mass - G,
            (c * (left + right) - s * local_x) * duty / mass,
        ];
        for ((p, v), a) in self.p.iter_mut().zip(&mut self.v).zip(accel) {
            *p += *v * TICK + 0.5 * a * TICK * TICK;
            *v += a * TICK;
        }
        let angular = (left - right) * self.lever * duty / inertia;
        self.angle = (self.angle + self.spin * TICK + 0.5 * angular * TICK * TICK).rem_euclid(TAU);
        self.spin += angular * TICK;
    }

    fn contacts(&mut self, field: &Terrain) {
        let ground = self.surface(field);
        self.landed = self.p[1] <= ground;
        if self.landed {
            if self.v[1] < -1.05 || self.speed() > 1.3 {
                self.loss = 1;
            }
            if self.fuel <= 0. {
                self.loss = 2;
            }
            self.p[1] = ground;
            self.v[1] = 0.;
            let speed = self.speed();
            if speed > 0. {
                let friction = (1. - 0.8 * G * TICK / speed).max(0.);
                self.v[0] *= friction;
                self.v[2] *= friction;
            }
        }
        for i in 0..4 {
            if i < 3 && self.done[i] == DIG {
                continue;
            }
            let (radius, h) = if i == 3 {
                (BASE_RADIUS, 3.82)
            } else {
                (ORE_RADIUS, 2.02)
            };
            let d = self.range(i);
            if d >= radius || self.p[1] - self.floor > h {
                continue;
            }
            if d < radius - 0.15 {
                self.loss = 3;
                break;
            }
            let n = self.offset(self.sites[i]).map(|x| x / d);
            let closing = self.v[0] * n[0] + self.v[2] * n[1];
            for (j, axis) in [0, 2].into_iter().enumerate() {
                self.p[axis] -= n[j] * (radius - d);
                self.v[axis] -= n[j] * closing.max(0.) * 1.18;
            }
        }
        if self.p[1] > 9.5 || self.p[0].abs() > LIMIT + 1. || self.p[2].abs() > LIMIT + 1. {
            self.loss = 4;
        }
    }
    fn tick(&mut self, input: Input, field: &Terrain) {
        if self.loss != 0 || self.launch > 315 {
            return;
        }
        let i = self.target();
        let dist = self.range(i);
        self.armed |= input.manual
            || input.mine
            || input.brake
            || input.waypoint.is_some()
            || distance(input.stick) > 0.02
            || input.yaw != 0.
            || input.vertical != 0.;
        if !self.armed {
            return;
        }
        let capture = input.mine && i < 3 && dist <= REACH;
        if self.launch == 0 {
            self.elapsed += 1;
        } else {
            self.launch += 1;
        }
        self.burn(
            if self.launch > 0 {
                Input::default()
            } else {
                input
            },
            capture,
        );
        self.beam = false;
        if self.launch > 0 {
            return;
        }
        self.contacts(field);
        if self.loss != 0 {
            return;
        }
        let stable = self.speed() < 0.68 && self.v[1].abs() < 0.55;
        if capture && stable && self.range(i) <= REACH && self.p[1] <= 4.4 && self.target() == i {
            self.done[i] += 1;
            self.beam = self.done[i] < DIG;
        }
        if i == 3 && dist <= DOCK && stable && self.p[1] <= 4.4 {
            self.launch = 1;
        }
    }
    pub fn advance(&mut self, dt: f64, command: Input, field: &Terrain) {
        self.remainder += dt.clamp(0., 0.25);
        while self.remainder >= TICK - 1e-12 {
            self.tick(command, field);
            self.remainder -= TICK;
        }
    }
    pub fn report(&mut self, terrain: &Terrain) -> *const f64 {
        let t = self.target();
        let d = self.range(t);
        let flag = |b| f64::from(u8::from(b));
        let clearance = self.p[1] - self.surface(terrain);
        let cargo = self.count() as f64;
        let mass = self.mass();
        let stop = self.stop_distance();
        let speed = self.speed();
        self.values[..18].copy_from_slice(&[
            self.p[0],
            self.p[2],
            self.angle,
            self.elapsed as f64 * TICK,
            cargo,
            t as f64,
            d,
            flag(t < 3 && d <= REACH),
            flag(self.beam),
            self.launch.saturating_sub(1) as f64 * TICK,
            flag(self.launch > 0),
            flag(self.armed),
            REACH,
            DOCK,
            LIMIT,
            GRADE,
            flag(self.safety),
            self.elapsed as f64,
        ]);
        for (i, [x, z]) in self.sites.into_iter().enumerate() {
            let p = 18 + i * 3;
            self.values[p..p + 3].copy_from_slice(&[
                x,
                z,
                self.done.get(i).copied().unwrap_or(0) as f64 / DIG as f64,
            ]);
        }
        self.values[30..].copy_from_slice(&[
            self.p[1],
            self.v[1],
            self.v[0],
            self.v[2],
            self.fuel / FUEL,
            mass,
            self.throttle[0],
            self.throttle[1],
            self.throttle[2],
            self.throttle[3],
            flag(self.manual),
            clearance,
            self.spin,
            flag(self.landed),
            self.loss as f64,
            flag(self.braking),
            stop,
            self.altitude,
            speed,
            G,
            MAX_LIFT,
            JET,
        ]);
        self.values.as_ptr()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fly(g: &mut Game, field: &Terrain, command: Input, ticks: usize) {
        for _ in 0..ticks {
            g.advance(TICK, command, field);
        }
    }

    #[test]
    fn unpowered_fall_and_impact() {
        let field = Terrain::new();
        let mut g = Game::new(0);
        let cut = Input {
            manual: true,
            ..Input::default()
        };
        fly(&mut g, &field, cut, 120);
        assert!((g.p[1] - (2.66 - G * 0.5)).abs() < 1e-10);
        assert!((g.v[1] + G).abs() < 1e-10);
        assert_eq!(g.fuel, FUEL);
        fly(&mut g, &field, cut, 120);
        assert_eq!(g.loss, 1);
        assert!(g.landed);
    }

    #[test]
    fn coast_until_retro_burn() {
        let field = Terrain::new();
        let mut g = Game::new(0);
        fly(
            &mut g,
            &field,
            Input {
                stick: [1., 0.],
                ..Input::default()
            },
            60,
        );
        let (speed, start, fuel) = (g.speed(), g.p[0], g.fuel);
        assert!((1.33..1.34).contains(&speed));
        fly(&mut g, &field, Input::default(), 120);
        assert_eq!(speed, g.speed());
        assert!((g.p[0] - start - speed).abs() < 1e-10);
        assert_eq!(g.p[1], 2.66);
        assert!(g.fuel < fuel);
        let predicted = g.stop_distance();
        let coast = g.p[0];
        fly(
            &mut g,
            &field,
            Input {
                brake: true,
                ..Input::default()
            },
            120,
        );
        assert!(g.speed() < 1e-10);
        assert!((g.p[0] - coast - predicted).abs() < 0.001);
    }

    #[test]
    fn cargo_changes_hover_and_stopping_distance() {
        let field = Terrain::new();
        let mut g = Game::new(0);
        g.v[2] = 2.;
        g.armed = true;
        let before = g.stop_distance();
        g.done = [DIG; 3];
        assert!(g.stop_distance() > before);
        fly(&mut g, &field, Input::default(), 1);
        assert!((g.throttle[0] - 204. * G).abs() < 1e-10);
        assert_eq!(g.v[1], 0.);
    }

    #[test]
    fn yaw_pair_has_zero_net_force() {
        let field = Terrain::new();
        let mut g = Game::new(0);
        fly(
            &mut g,
            &field,
            Input {
                yaw: 1.,
                ..Input::default()
            },
            50,
        );
        assert_eq!(g.throttle[2], -g.throttle[3]);
        assert!(g.spin > 0. && g.angle > PI);
        assert_eq!(g.speed(), 0.);
    }

    #[test]
    fn all_mining_orders_deliver_with_fuel_remaining() {
        let field = Terrain::new();
        for level in 0..3 {
            for order in [
                [0, 1, 2],
                [0, 2, 1],
                [1, 0, 2],
                [1, 2, 0],
                [2, 0, 1],
                [2, 1, 0],
            ] {
                let mut g = Game::new(level);
                for i in order.into_iter().chain([3]) {
                    let d = g.range(i);
                    let offset = g.offset(g.sites[i]);
                    let range = if i == 3 { 5.2 } else { 4.65 };
                    let goal =
                        std::array::from_fn(|axis| g.sites[i][axis] - offset[axis] * range / d);
                    let navigation = Input {
                        waypoint: Some(goal),
                        ..Input::default()
                    };
                    for _ in 0..1200 {
                        g.advance(TICK, navigation, &field);
                        if g.launch > 0 || (g.range(i) < REACH && g.speed() < 0.15) {
                            break;
                        }
                    }
                    if i < 3 {
                        fly(
                            &mut g,
                            &field,
                            Input {
                                mine: true,
                                ..Input::default()
                            },
                            175,
                        );
                        assert_eq!(
                            g.done[i], DIG,
                            "sector {level} order {order:?} site {i}, position {:?}, goal {goal:?}",
                            g.p
                        );
                    }
                }
                assert_eq!(g.loss, 0, "sector {level} order {order:?}");
                assert!(
                    g.launch > 0 && g.fuel > 0.,
                    "sector {level} order {order:?}"
                );
            }
        }
    }

    #[test]
    fn soft_touchdown_cuts_lift_and_takeoff_needs_fuel() {
        let field = Terrain::new();
        let mut g = Game::new(0);
        fly(
            &mut g,
            &field,
            Input {
                vertical: -1.,
                ..Input::default()
            },
            600,
        );
        assert!(g.landed && g.loss == 0);
        assert_eq!(g.throttle[0], 0.);
        let remaining = g.fuel;
        fly(
            &mut g,
            &field,
            Input {
                vertical: 1.,
                ..Input::default()
            },
            180,
        );
        assert!(!g.landed && g.p[1] > 2. && g.fuel < remaining);
        g.fuel = 0.00001;
        fly(&mut g, &field, Input::default(), 600);
        assert_eq!(g.loss, 2);
    }
}
