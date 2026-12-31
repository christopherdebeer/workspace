# Rev 3A against the goal: what to keep, what to change
31 December 2026. A review of the [rev 3A board](/simcap/a/2026-12-31-hardware-rev3a.md) from its KiCad files, the chips' data sheets and our own simulated wearers. Nothing has been built or measured.

**In short:** the idea serves the goal: one puck in the palm, with two chips on one small board. It should not be ordered as drawn. It needs a small revision, so that it drops into a case made for the original Puck, and a second chip that reads further. Before that comes a bench test that needs no new board at all.

## What is right
- **Two chips, 24.5 mm apart, on one stiff board.** That is what our two-sensor tests assume, and there two sensors beat one by a wide margin: [85 % against 40 in new movements](/simcap/notes/2026-12-29-ladder-v1.md) when told how the puck is worn, and 85 against 30 after a 20-second warm-up.
- **Its angle.** Held in line with the strap, it does as well as at the ladder's angle, so the case needs no special turn.
- **It can answer both questions.** Reading chip A alone and both together, on the same movements, compares one sensor with two fairly.
- **The wiring.** All six chips' connections agree with their data sheets.

## What to change before ordering
1. **Make it fit where the original Puck fits.** A case can hold the Puck's board one way round, because the Puck's button is on the battery side and drops into a gap in the base. That is what keeps the board from turning, and it is how a press on the top reaches the button. Rev 3A has its button on the other side, so it would have neither. Its battery is also off centre the opposite way: turned so that chip A is where the Puck's chip is, the battery would hit the base by about 1 mm. And at 29.0 mm it is .3 mm wider than the Puck's board as we have it. Copying the Puck's outline, button and battery position solves all three.
2. **Use the clip without nickel.** Nickel is magnetic, and one end of the clip sits right behind chip B. The same clip is sold with a gold finish instead (BC-2003-G).
3. **Move chip B's two wires.** They use pins next to the radio (P0.30 and P0.31), where the maker asks for slow signals only. It may cost some Bluetooth range.
4. **Give chip B its own larger capacitor,** 10 µF, as its data sheet shows. The nearest is 5 mm away.
5. **Look for a second chip that reads further.** The reasons are in the last section.

## What to measure first
- **The battery is the largest unknown.** Its steel case is 2.8 mm from chip A and 1.8 from chip B, and the maker of chip A prefers 8. There is no room for that on a board this size with this battery. Our simulated two-sensor world has no steel in it. Measure the field with the battery in place, and with the board powered by wires.
- **Read both chips at the same moment.** The board's test program reads one 40 times a second and the other 50, each in its own time. If the two readings are 10 ms apart, the field has moved 1 to 2 µT as a rule and 10 in the busiest tenth of the time. Our tests allow for .5. Both chips can be told to take a reading together, so this is a change to the program and not to the board.
- **How true the chips are.** Their sensitivity may be off by 5 and 7 %, which is tens of µT close to a magnet. Each has to be calibrated, or the warm-up has to learn it.

**The first two need no new board.** An original Puck.js v2.1 and a small ready-made board with the second chip, about 24 mm away in the same case, would show whether two sensors work as well on a hand as they do here. The rev 3A note suggests the same.

## How far can the chips read?
Less far than the headline on their data sheets. Chip A should not have more than 1.6 mT on any axis for long, though it can show 3. Chip B can drop from 5 mT to 2.5 when the field is strong across the axis it is measuring. This is how often our 24 recorded sessions go past that:

| % of readings in new movements | Chip A | Chip B, as the ladder has it | Chip B, board in line with the strap |
|---|---|---|---|
| Past the headline limit | 0 | 20 | 11 |
| Past the careful limit | 11 | 24 | 20 |

In daily activities it is 2 % or less throughout. In line with the strap, chip B sits 5 mm nearer the wrist, and that alone halves the first number.

**Should chip B be one that reads further?** Yes, by the rule [written down first](/simcap/notes/2026-12-29-ladder-v1.md), which asked for 10 points more in new movements. It got 11.7, with five times the noise. That is a narrow pass, and one session of twelve gives most of it.

```chart
{"type":"bars","title":"Two sensors in line with the strap, told how it is worn","unit":"% with every finger right","series":["chip B as drawn, careful limits","a chip B that reads further"],"rows":[["daily activities",98.3,99.2],["new movements",84.2,95.8]],"note":"24 recorded sessions, 12 of each kind. Likely ranges in new movements: 65 to 98, and 89 to 100."}
```

**Which one is open.** The MLX90397 reads to 50 mT with about 2.4 µT of noise. But its data sheet gives a hysteresis of 200 µT, an error left behind by an earlier strong field, without explaining it. If that is real, the chip is no use here. It has to be measured on a ready-made board first, or another chip found. If none is good enough, chip B as drawn still works well except when the little finger stays close to it.

Repeat the table: `SECOND=22.34,-10.04 python3 devtools/simcap-ladder-why.py board 9500`, and without `SECOND` for the ladder's place. The recordings are not in the repo.
