# FlowXP: rules for any change

Read `design.md` before any UI work, and `brain.md` for architecture and status. These ten rules apply to every screen you build or change, on the website and the phone app:

1. Every tap target is at least 44 px (the phone app uses 48 to 52).
2. Body text and text fields are at least 16 px. Captions may be smaller but never below 12 px.
3. A label sits close over its own field; fields have more space between them, and groups more again.
4. Anything that takes longer than 400 ms shows progress right away (a skeleton, not a blank).
5. No list or menu over about seven items without grouping it.
6. Text contrast is at least 4.5:1 against its background, in light and dark themes.
7. Related settings sit together in one container.
8. The most important items go first or last.
9. The app carries the complexity: smart defaults, no busywork for people.
10. Flows with steps show how close people are to done.

Also: no gradients or glow, no emoji as icons (one icon set), no badges that mean nothing (NEW, HOT, LIVE), no cards inside cards, no animation that loops except loading skeletons. Animate only what changes, keep it under half a second, and respect reduced motion. Haptics only at real moments (a payment taken, a switch flipped, a refresh), never on ordinary taps or typing.
