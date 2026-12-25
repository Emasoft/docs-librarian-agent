## [6.0.1] — 2026-12-05

### Bug Fixes

- **sample-code:** Share one deadline across both body reads (TRDD-7L1FXKQU) (cb80a86)

### Documentation

- **publish:** Keep the rendered release notes for 6.0.0 (d4688ca)
- **deps:** Correct who pulls in cross-spawn (TRDD-NVCRSC0D) (d1fc2f9)
- **trdd:** Record "decide yourself but publish" and the 6.0.0 release (TRDD-NVCRSC0D) (624bd69)
- **trdd:** Close TRDD-NVCRSC0D as published (72e8eaa)
- Add TRDD-P0HNILDL — follow-ups owed after the 6.0.0 rename (c39d101)
- Add TRDD-BWYWD57O — refs deletion as a user-approval proposal (2182b3d)
- Add TRDD-R62UZLLT; record the SHA twin check on TRDD-BWYWD57O (a2e33ad)
- **trdd:** Record the testing-column criteria check on TRDD-P0HNILDL (47c92e6)
- **trdd:** Record criterion-1 and close-verdict corrections on TRDD-P0HNILDL (d2652fc)
- **trdd:** Carry the rename and keyword-topic corrections onto A7SPO2N1 and 3TQ6K93M (446f22c)
- **http:** Reword the stale avoid-detection comment (TRDD-30ON4G7Y) (aea67dd)
- **readme:** State why the User-Agent is rotated (TRDD-30ON4G7Y) (7746d44)
- **trdd:** Record the 30ON4G7Y comment and README fixes (bb21d64)
- **trdd:** Close TRDD-3TQ6K93M as complete (1bf3f21)
- **trdd:** Close TRDD-A7SPO2N1 as complete; archive its evidence (7c56ae1)
- **trdd:** Close TRDD-09HIQGGT as complete (0852d48)
- **reports:** Record the evidence behind the three card closures (db40c1e)
- **readme:** Drop the unsupported reason for the Safari-only pool (TRDD-30ON4G7Y) (06ea1a2)
- **trdd:** Close TRDD-7L1FXKQU as complete (b801c61)
- **trdd:** Record the executed starved-read test on the follow-ups card (TRDD-7L1FXKQU) (0c21570)
- **trdd:** Correct the 7L1FXKQU evidence line to the version that catches both mutations (TRDD-7L1FXKQU) (db2bbb5)
- **trdd:** Record LLK9H3EW mutation evidence and tick all three criteria (ee0aef1)
- **trdd:** Close QTGO9IRI and ENI8BEI9 with executed evidence (a7def21)
- **trdd:** Close LLK9H3EW — behavioural tests written, mutation evidence recorded (c7b308b)
- **trdd:** Add MXIYJEC7 — the lazy warm-up policy needs the user's choice (8115517)
- **tests:** Soften the warm-up-publish claim in three comment blocks (f2357c3)
- **trdd:** Mark the comment-softening follow-up done on P0HNILDL (bb63228)

### Miscellaneous Tasks

- **cspell:** Scope "comfusing" and "héllo" to their files (TRDD-NVCRSC0D) (c066e18)
- **bundle:** Rebuild for the sample-code deadline fix (TRDD-7L1FXKQU) (c00b517)

### Testing

- **cc-docs:** Drop the warm-up stub that could never matter (TRDD-NVCRSC0D) (5717833)
- **sample-code:** Prove the shared body deadline starves the second read (TRDD-7L1FXKQU) (d2cf782)
- **sample-code:** Prove the deadline is shared, not merely fast (TRDD-7L1FXKQU) (49563f6)
- **sample-code:** Assert the first body drained, and record the mutation runs (TRDD-7L1FXKQU) (4cf58cc)
- **http-client:** Make the stats test able to fail, with mutation evidence (TRDD-LLK9H3EW) (2639fbd)
