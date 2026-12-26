//! The automatic pilot drives the normal propulsion, collision and mining steps.
//! Follow a rock's world address across changes to the streamed neighborhood.
use super::*;
use crate::belt::Address;

#[derive(Default)]
pub(super) struct Guidance {
    pub active: bool,
    pub manual_ticks: u32,
    pub ticks: u32,
    target: Option<Address>,
    scatter: Option<(Point, u32)>,
    next_pulse: u32,
    controls: Input,
}

impl Game {
    /// Place the opening seam in range of the cutter on the first frame.
    pub fn launch_showcase(&mut self) {
        self.rocks[15].opening_seam();
        self.v = [0.08, 0.03, -0.42];
        self.guide.target = Some(self.rocks[15].key);
        self.roam(0.05);
    }
    pub fn handoff(&mut self) {
        if self.guide.active {
            self.guide = Guidance {
                manual_ticks: self.guide.manual_ticks,
                ..Guidance::default()
            };
            self.picked = 0.;
            self.tractor = false;
        }
    }
    fn quarry(&self) -> Option<Rock> {
        let forward = self.world([0., 0., 1.]);
        let mut selected = None;
        let mut best = f64::INFINITY;
        for rock in &self.rocks {
            if rock.hp == 0 {
                continue;
            }
            let delta = sub(rock.p, self.p);
            let d2 = dot(delta, delta);
            if d2 > 125. * 125. {
                continue;
            }
            if self.guide.target == Some(rock.key) {
                return Some(*rock);
            }
            let distance = d2.sqrt();
            let facing = dot(delta, forward) / distance.max(0.01);
            let cost = distance + 34. * (1. - facing) + 0.5 * rock.r;
            if cost < best {
                selected = Some(*rock);
                best = cost;
            }
        }
        selected
    }
    fn guide_controls(&mut self) -> Input {
        let mut controls = Input {
            lens: [2., 2., 0., 0.],
            ..Input::default()
        };
        let mut destination = self.world([0., 0., 50.]);
        let mut drift = ZERO;
        let mut arrival = 0.;
        let mut max_speed = 8.6;
        let mut collecting = false;
        if let Some((center, until)) = self.guide.scatter {
            let remaining = self
                .drops
                .iter()
                .any(|d| d.ttl > 0. && norm(sub(d.p, center)) < 16.);
            if remaining && self.guide.ticks < until {
                destination = sub(center, self.p);
                controls.tractor = true;
                collecting = true;
                max_speed = 7.5;
            } else {
                self.guide.scatter = None;
            }
        }
        if !collecting {
            if let Some(rock) = self.quarry() {
                self.guide.target = Some(rock.key);
                destination = sub(rock.p, self.p);
                drift = rock.v;
                arrival = rock.r + 7.;
                let d = norm(destination);
                let [right, up, forward] = self.local(destination);
                if rock.r < 1. {
                    arrival = 3.9;
                    max_speed = 0.6;
                }
                if forward > d * 0.56 && d < 36. && self.guide.ticks >= self.guide.next_pulse {
                    controls.cursor = Some([right / (2. * forward), up / (2. * forward)]);
                    controls.fire = true;
                }
            }
        }
        let distance = norm(destination).max(0.001);
        let direction = destination.map(|n| n / distance);
        let speed = ((distance - arrival) * 0.78).clamp(-2.8, max_speed);
        let mut desired = add(drift, direction, speed);
        let [right, up, forward] = self.local(direction);
        if !collecting {
            controls.yaw = (right.atan2(forward) * 0.92).clamp(-0.31, 0.31);
            controls.pitch = (up.clamp(-1., 1.).asin() * 1.05).clamp(-0.27, 0.27);
            if arrival < 9. && distance < 6. {
                controls.yaw *= 0.13;
                controls.pitch *= 0.13;
            }
        }
        // Estimate closest approach over the next three seconds. Bias the
        // requested velocity away from obstructions before commanding the jets.
        for rock in &self.rocks {
            if rock.hp == 0 || self.guide.target == Some(rock.key) {
                continue;
            }
            let offset = sub(self.p, rock.p);
            if dot(offset, offset) > 42. * 42. {
                continue;
            }
            let v = sub(add(self.v, sub(desired, self.v), 0.52), rock.v);
            let t = (-dot(offset, v) / dot(v, v).max(0.01)).clamp(0., 3.);
            let separation = add(offset, v, t);
            let gap = norm(separation);
            let clear = rock.r + 5.8;
            if gap < clear {
                let outward = if gap < 0.05 {
                    self.world([0., 1., 0.])
                } else {
                    separation.map(|n| n / gap)
                };
                desired = add(desired, outward, (clear - gap) * 1.12);
            }
        }
        let dv = self.local(sub(desired, self.v));
        controls.thrust = cap(dv.map(|v| v * self.mass() / (2. * JET) * 1.45), 0.91);
        controls
    }
    pub fn roam(&mut self, dt: f64) {
        if self.quota != 0 || self.over() {
            return;
        }
        self.guide.active = true;
        self.remainder += dt.clamp(0., 0.25);
        while self.remainder >= DT - 1e-12 {
            // Guidance runs at 20 Hz. Physics stays at 120 Hz.
            if self.guide.ticks.is_multiple_of(6) {
                self.guide.controls = self.guide_controls();
            }
            self.tick(self.guide.controls);
            self.guide.ticks += 1;
            self.remainder -= DT;
        }
    }
    pub(super) fn record_seam(&mut self, rock: Rock) {
        if self.guide.active {
            self.guide.scatter = Some((rock.p, self.guide.ticks + 720));
            self.guide.target = None;
            self.guide.controls.fire = false;
        }
    }
    pub(super) fn pulse_delay(&mut self) {
        if self.guide.active {
            self.guide.controls.fire = false;
            self.guide.next_pulse = self.guide.ticks + 48;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn observe_mine_and_resume_the_same_flight() {
        let mut game = Game::new(3);
        game.launch_showcase();
        let mut loose = false;
        let mut recovered = false;
        for _ in 0..180 {
            game.roam(0.1);
            loose |= game.drops.iter().any(|d| d.ttl > 0.);
            recovered |= game.picked > 0. || game.drops.iter().any(|d| d.pulled);
        }
        assert!(loose && recovered && norm(game.p) > 60.);
        assert_eq!(
            (game.fuel, game.hull, game.cargo, game.shots, game.killed),
            (TANK, 4, 0, 0, 0)
        );
        assert_eq!(game.guide.manual_ticks, 0);
        let (p, v) = (game.p, game.v);
        let forward = game.world([0., 0., 1.]);
        let field: Vec<_> = game.rocks.iter().map(|r| (r.p, r.hp)).collect();
        game.handoff();
        assert!(!game.guide.active);
        assert_eq!((game.p, game.v, game.world([0., 0., 1.])), (p, v, forward));
        assert!(game.rocks.iter().map(|r| (r.p, r.hp)).eq(field));
        game.advance(0.1, Input::default());
        assert_eq!(game.guide.manual_ticks, 12);
        assert!(norm(sub(game.p, add(p, v, 0.1))) < 1e-8);
        game.roam(0.2);
        assert_eq!(game.guide.manual_ticks, 12);
    }

    #[test]
    fn sector_challenges_never_engage_guidance() {
        let mut game = Game::new(0);
        game.roam(0.25);
        assert!(!game.guide.active);
        assert_eq!(game.elapsed, 0);
    }
}
