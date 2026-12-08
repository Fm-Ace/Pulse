/// PDH can accept some paths before their peers (e.g. while the GPU driver starts).
/// Keep working handles and their rate baselines; retry only the missing paths.
pub(super) fn register_missing<H, P, const N: usize>(
    slots: [(&mut Option<H>, P); N],
    mut add: impl FnMut(P) -> Option<H>,
) {
    for (slot, path) in slots {
        if slot.is_none() {
            *slot = add(path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn driver_arriving_late_does_not_replace_healthy_handles() {
        let (mut gpu, mut disk) = (None, None);
        register_missing([(&mut gpu, "gpu"), (&mut disk, "disk")], |p| {
            (p == "disk").then_some(41)
        });
        assert_eq!((gpu, disk), (None, Some(41)));
        register_missing([(&mut gpu, "gpu"), (&mut disk, "disk")], |p| {
            assert_eq!(p, "gpu");
            Some(42)
        });
        assert_eq!((gpu, disk), (Some(42), Some(41)));
    }
}
