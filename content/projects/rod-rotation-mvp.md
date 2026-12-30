# DexTwist: Three-Finger In-Hand Rotation

**Role:** Research lead  
**Stack:** MuJoCo, Stable-Baselines3 PPO, DexScrew-inspired rewards  
**Links:** [Interactive demo](https://ypx19.github.io/projects/dextwist/) · [Mass sensing](https://ypx19.github.io/projects/dextwist/#mass-sense)

## Summary
RL study of three-finger rotation under tip constraints. A separate offline model estimates tool mass from recorded motion and contacts; its predictions do not control the hand.

## Highlights
- Curriculum eval success @ s=1: **100%** vs **20%** without curriculum (matched 1M-step budget)
- Side-by-side ablation videos + interactive demo gallery on GitHub Pages
- Documents assist cliffs, contact-reward bugs, and revolute vs tip-connect transfer

## Media
- `assets/projects/rod-rotation-screwdriver.mp4` — MuJoCo cinematic (left half)
- `assets/projects/rod-rotation-isaacgym.mp4` — IsaacGym parallel cinematic (right half)
- [Full gallery](https://ypx19.github.io/projects/dextwist/#demos)
