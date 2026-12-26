//! T–01 discrete line. One slot per station or accumulation zone.
//! The route comes from FormaRust production planning at compile time.
use std::cell::RefCell;

#[derive(Clone, Copy, PartialEq, Debug)]
enum Stage {
    Travel,
    Cut,
    Stitch,
    Test,
}

include!(concat!(env!("OUT_DIR"), "/recipe.rs"));

const HZ: u32 = 20;
const TRANSFER: u32 = 6 * HZ;
const BATCH: usize = 120;
const CELLS: [Stage; 7] = [
    ROUTE[0],
    Stage::Travel,
    ROUTE[1],
    Stage::Travel,
    Stage::Travel,
    ROUTE[2],
    Stage::Travel,
];
const HEADER: usize = 11;
const N: usize = HEADER + CELLS.len() * 3;

impl Stage {
    fn dwell(self) -> u32 {
        match self {
            Self::Travel => 0,
            Self::Cut | Self::Stitch => 18 * HZ,
            Self::Test => 10 * HZ + HZ / 2,
        }
    }
}

#[derive(Copy, Clone, Default)]
struct Job {
    id: u32,
    age: u32,
}

impl Job {
    fn move_fraction(self) -> f64 {
        self.age.min(TRANSFER) as f64 / TRANSFER as f64
    }

    fn work_fraction(self, stage: Stage) -> f64 {
        if self.id == 0 || stage == Stage::Travel {
            return 0.;
        }
        self.age.saturating_sub(TRANSFER) as f64 / stage.dwell() as f64
    }
}

#[derive(Clone)]
struct Line {
    cells: [Job; CELLS.len()],
    issued: u32,
    discharged: u32,
    receipts: [u32; BATCH],
    ticks: u32,
    fraction: f64,
    output: [f64; N],
}

impl Line {
    fn new() -> Self {
        Self {
            cells: [Job::default(); CELLS.len()],
            issued: 0,
            discharged: 0,
            receipts: [0; BATCH],
            ticks: 0,
            fraction: 0.,
            output: [0.; N],
        }
    }

    fn launch() -> Self {
        // Every visible insert has a real start event, including on first paint.
        let mut a = Self::new();
        for _ in 0..176 * HZ {
            a.tick(true);
        }
        a
    }

    fn tick(&mut self, online: bool) {
        if self.discharged == BATCH as u32 {
            return;
        }
        self.ticks += 1;
        for i in (0..CELLS.len()).rev() {
            let mut item = self.cells[i];
            if item.id == 0 {
                continue;
            }
            let limit = TRANSFER + CELLS[i].dwell();
            // An outage holds the test fixture. Conveyors may still deliver a panel to it.
            if CELLS[i] == Stage::Test && !online && item.age >= TRANSFER {
                continue;
            }
            item.age = (item.age + 1).min(limit);
            self.cells[i] = item;
            if item.age < limit {
                continue;
            }
            if i + 1 == CELLS.len() {
                debug_assert_eq!(item.id, self.discharged + 1);
                self.receipts[self.discharged as usize] = self.ticks;
                self.discharged += 1;
            } else if self.cells[i + 1].id == 0 {
                self.cells[i + 1] = Job {
                    id: item.id,
                    age: 0,
                };
            } else {
                continue;
            }
            self.cells[i] = Job::default();
        }
        if self.cells[0].id == 0 && self.issued < BATCH as u32 {
            self.issued += 1;
            self.cells[0] = Job {
                id: self.issued,
                age: 0,
            };
        }
    }

    fn read(&mut self) -> *const f64 {
        let mut stitched = self.discharged as f64;
        for (i, item) in self.cells.iter().enumerate() {
            let work = item.work_fraction(CELLS[i]);
            let visible = if i == 2 {
                ((work - 0.08) / 0.84).clamp(0., 1.)
            } else {
                work
            };
            if item.id != 0 {
                if i == 2 {
                    stitched += visible;
                } else if i > 2 {
                    stitched += 1.;
                }
            }
            let p = HEADER + 3 * i;
            self.output[p..p + 3].copy_from_slice(&[item.id as f64, item.move_fraction(), visible]);
        }
        let rate = self.receipts[..self.discharged as usize]
            .iter()
            .rev()
            .take_while(|&&t| self.ticks - t < 60 * HZ)
            .count();
        let queue = self.cells[3..=4]
            .iter()
            .filter(|v| v.id > 0 && v.age >= TRANSFER)
            .count();
        let blocked = self.cells[2].age >= TRANSFER + Stage::Stitch.dwell();
        self.output[..HEADER].copy_from_slice(&[
            self.ticks as f64 / HZ as f64,
            self.issued as f64,
            self.discharged as f64,
            rate as f64,
            queue as f64,
            u8::from(blocked) as f64,
            stitched * THREAD_UM as f64 / 1e6,
            BATCH as f64,
            WIDTH_MM as f64,
            THREAD_UM as f64 / 1e6,
            OHMS,
        ]);
        self.output.as_ptr()
    }

    fn step(&mut self, seconds: f64, online: bool) -> *const f64 {
        if seconds.is_finite() {
            self.fraction += seconds.clamp(0., 60.) * HZ as f64;
        }
        let count = self.fraction.floor() as u32;
        self.fraction -= count as f64;
        for _ in 0..count {
            self.tick(online);
        }
        self.read()
    }
}

thread_local! { static STATE:RefCell<Line>=RefCell::new(Line::new()); }

/// Start with either an empty line or 176 simulated seconds of production.
#[no_mangle]
pub extern "C" fn reset(warm: u32) -> *const f64 {
    STATE.with(|line| {
        let mut l = line.borrow_mut();
        *l = if warm == 0 {
            Line::new()
        } else {
            Line::launch()
        };
        l.read()
    })
}

/// Return the current measurements followed by seven (ID, transfer, operation) triples.
#[no_mangle]
pub extern "C" fn step(seconds: f64, online: u32) -> *const f64 {
    STATE.with(|line| line.borrow_mut().step(seconds, online != 0))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn conserved(line: &Line) {
        let mut next = line.discharged;
        let mut prev = f64::INFINITY;
        for (i, j) in line
            .cells
            .iter()
            .enumerate()
            .rev()
            .filter(|(_, j)| j.id > 0)
        {
            next += 1;
            assert_eq!(j.id, next);
            let center = i as f64 + j.move_fraction();
            assert!(prev - center >= 0.999999);
            prev = center;
        }
        assert_eq!(next, line.issued);
    }

    #[test]
    fn uninterrupted() {
        let mut a = Line::new();
        while a.ticks < 3000 * HZ && a.discharged < BATCH as u32 {
            a.tick(true);
            conserved(&a);
        }
        assert_eq!(a.discharged, BATCH as u32);
        assert_eq!(a.receipts[0], 1 + 88 * HZ + HZ / 2);
        for pair in a.receipts.windows(2) {
            assert_eq!(pair[1] - pair[0], 24 * HZ);
        }
        a.read();
        assert!((a.output[6] - 102.4704).abs() < 1e-6);
        assert_eq!(WIDTH_MM, 120);
    }

    #[test]
    fn block_and_recover() {
        let mut a = Line::launch();
        a.read();
        assert_eq!(&a.output[..4], &[176., 8., 4., 2.]);
        a.step(60., false);
        a.step(60., false);
        assert_eq!(&a.output[1..6], &[10., 4., 0., 2., 1.]);
        let b = a.clone();
        a.step(60., false);
        assert_eq!(&a.output[1..], &b.output[1..]);
        a.step(60., true);
        a.step(60., true);
        assert!(a.discharged > 4);
        assert_eq!(a.output[5], 0.);
        conserved(&a);
    }

    #[test]
    fn interrupted_many_times() {
        let mut a = Line::new();
        let mut before = 0.;
        for time in 0..150000 {
            a.tick((time / 379) % 3 != 0);
            conserved(&a);
            a.read();
            assert!(a.output[6] >= before);
            before = a.output[6];
        }
        assert_eq!(a.discharged, BATCH as u32);
    }
}
