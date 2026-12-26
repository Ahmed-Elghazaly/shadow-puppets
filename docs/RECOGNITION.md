# Recognising hand shadows

How Umbra decides that a hand is making a rabbit, a fox, a dog, a swan or
(with two hands) a bird, and how sure we can be that it is right.

```
MediaPipe Hand Landmarker: 21 landmarks per hand, per frame
      │
      ▼
observe()          mirror for display; put x, y and z on one scale (frame heights)
      ▼
measureHand()      finger bends, thumb contacts, how bunched the tips are, which way the hand points …
      ▼
POSE_RULES         soft truth values → an "enter" score and a "hold" score per puppet
      ▼
PoseRecogniser     smoothing · enter threshold + margin + dwell · hold + grace · lost-hand grace · the bird
      ▼
Scene              stable actors: "rabbit:3", "bird:1+2", "hand:4"
```

## 1. Which coordinates to trust

MediaPipe returns two sets of landmarks: image landmarks (x and y as fractions
of the frame, z a relative depth on roughly the x scale) and metric "world"
landmarks (metres around the hand's centre). The world landmarks look like the
obvious choice for measuring joint angles (the Thin Air air piano
uses them). But measured on MediaPipe's own sample photos, they fold badly for
some views of the back of the hand:

| Photo                                  | Index / middle / ring / pinky bend, world landmarks | … image landmarks (x, y, z on one scale) |
| -------------------------------------- | --------------------------------------------------- | ---------------------------------------- |
| open hand, back to camera (left_hands) | 148° / 73° / 133° / 92°                             | 24° / 21° / 17° / 14°                    |
| the same photo mirrored                | 50° / 54° / 67° / 75°                               | 22° / 15° / 14° / 14°                    |
| V sign (victory)                       | 51° / 35° / 167° / 185°                             | 17° / 22° / 178° / 178°                  |

An open hand read as half-closed would break the dog and the bird, so Umbra
measures everything on the image landmarks with every axis in frame heights
(`HandObservation.shape`): x × aspect, y, z × aspect. Straight fingers then
read 10–30° and curled ones 175–260° in every photo, mirrored or not, rotated
or not. (Hand shadows are 2D projections anyway: what matters is what the
camera, standing in for the lantern, sees.)

## 2. Features

`measureHand()` turns 21 points into the handful of numbers the poses are
written in. Distances are in palm lengths (wrist to middle knuckle), so they
do not depend on hand size or distance:

| Feature             | What it is                                                                     |
| ------------------- | ------------------------------------------------------------------------------ |
| `flex[finger]`      | Total bend at the knuckle, middle and end joints, degrees                      |
| `thumbToTip[f]`     | Thumb tip to that fingertip                                                    |
| `thumbToFinger[f]`  | Thumb tip to the nearest of that finger's middle joint, end joint or tip       |
| `thumbReach`        | Thumb tip to the index knuckle: tucked in (0.2–0.5) or sticking out (0.65–0.9) |
| `tipSpread`         | Mean distance of the index, middle and ring tips from their centre             |
| `pinchReach`        | Centre of the thumb, index and middle tips to the centre of the palm           |
| `fingerHeading`     | Screen direction of the four fingers                                           |
| `thumbAboveFingers` | How far the thumb tip is above the line of the index finger, on screen         |
| `pinkyDrop`         | Angle the little finger has swung away from the ring finger: the dog's jaw     |

Measured on the real photos (as is):

| Photo                   | Bend i / m / r / p, ° | Thumb reach | Tip spread | Pinch reach |
| ----------------------- | --------------------- | ----------- | ---------- | ----------- |
| V sign (victory)        | 17 / 22 / 178 / 178   | 0.48        | 0.61       | 0.85        |
| thumbs up               | 193 / 260 / 248 / 224 | 0.88        | 0.18       | 0.64        |
| fist                    | 185 / 221 / 235 / 244 | 0.20        | 0.17       | 0.36        |
| pointing up             | 21 / 190 / 231 / 241  | 0.30        | 0.61       | 0.58        |
| open hand (left_hands)  | 24 / 21 / 17 / 14     | 0.68        | 0.33       | 1.17        |
| open hand (right_hands) | 22 / 16 / 14 / 13     | 0.64        | 0.31       | 1.14        |

These numbers set the edges of the ramps below.

## 3. Poses as soft rules

Each pose is a conjunction of plain statements ("the index finger is
straight", "the thumb touches the ring finger"), each a smooth ramp from 0
to 1 (`smoothstep`), combined with a fuzzy AND: the pose is only as true as
its least true statement. Writing them this way keeps every threshold
readable and testable, and makes a near miss degrade smoothly rather than
flip.

| Statement | Ramp                                           |
| --------- | ---------------------------------------------- |
| straight  | bend 45° → 90° falls from 1 to 0               |
| bent      | bend 50° → 95° rises from 0 to 1               |
| curled    | bend 105° → 155° rises                         |
| uncurled  | bend 130° → 170° falls                         |
| touching  | thumb-to-finger 0.30 → 0.52 palm lengths falls |
| thumb out | thumb reach 0.42 → 0.60 rises                  |
| sideways  | fingers within 38°–58° of horizontal (the dog) |

Every puppet has **two** scores:

- **enter**, strict: what it takes for the puppet to appear. A rabbit needs the
  index and middle fingers straight, the ring and little fingers curled, and
  the thumb holding them (or at least tucked in).
- **hold**, looser: what it takes to stay. Once the fox is on stage it can open
  its mouth wide (the thumb leaves the snout, which its entry rule forbids)
  without disappearing; the rabbit can fold an ear. Holds also compare fingers
  with each other ("the head fingers are at least 35–75° more bent than the
  ears"), which keeps working when the whole hand relaxes or is seen at an
  angle, and stops a loosely half-closed hand from keeping a puppet.

| Puppet | Enter                                                                                               | Move it                                     |
| ------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Rabbit | index + middle straight; ring + little curled; thumb on them or tucked in                           | fingers = ears; slide the thumb to nibble   |
| Fox    | index + little straight; middle + ring bent and touching the thumb                                  | open the thumb to talk; fingers = ears      |
| Dog    | index, middle, ring straight and together; thumb out and above them; fingers sideways               | drop the little finger to bark; thumb = ear |
| Swan   | thumb on the index or middle tip; tips bunched; fingers bent but not a fist; the pinch held forward | part the thumb to open the beak             |
| Bird   | two open hands, thumbs within 0.45–0.8 palm lengths, similar size on screen                         | bend the fingers to flap                    |

A spread open hand is no puppet: it is "your hand", and its own shadow (with
the forearm) is drawn.

## 4. Over time

`PoseRecogniser` turns per-frame scores into a stable scene:

- **Hand ids.** MediaPipe returns hands in any order; `HandAssociator` matches
  each to the nearest hand of the last frames.
- **Smoothing.** Scores are low-pass filtered with a 90 ms time constant.
- **Appearing.** A pose must score at least 0.6, beat the current shape by 0.15,
  and keep doing so for 140 ms. A hand moving from one shape to another often
  passes through a third for a frame or two; the dwell stops it flashing up.
- **Staying.** A puppet stays while its hold score is above 0.35, or has been
  below it for less than 220 ms.
- **Switching.** Another pose takes over by the appearing rule, so a fox can turn
  straight into a rabbit.
- **Lost hands.** A hand that disappears keeps its puppet for 300 ms (tracking
  drops a frame now and then).
- **The bird.** Decided the same way for a pair of hands. A hand that really is
  making a puppet of its own is not half of a bird, but one that is only
  holding on to a puppet it has stopped making gives way.

## 5. How sure can we be?

Three layers of tests, from synthetic to real:

**Real photos through the real model** (`tests/realHands.test.ts`). The
landmarks MediaPipe's own model reports for its public sample photos, plus
mirrored, rotated (±25°, ±50°), shrunk and two-hand composites of them (41
cases, made by `scripts/extract-landmarks.mjs`):

- the V-sign photo (which is exactly the rabbit shadow) scores ≥ 0.9 as a
  rabbit in all 7 variants, and < 0.05 as anything else;
- the thumbs-up, fist, pointing and open-hand photos (29 variants) score < 0.1
  for every puppet;
- two open hands with touching thumbs score ≥ 0.9 as a bird in all 4 variants,
  and 0 when pulled apart.

The browser test "real hands on camera become a rabbit, then a bird" feeds the
same photos through Chromium's fake camera into the real model in the real
app, and waits for the puppets.

**Two hundred people's worth of variation** (`tests/accuracy.test.ts`). The
ghost hand makes each shape 200 times with the differences a real person
brings: every joint off by up to ±8°, the hand turned ±25° in the picture and
±25° away from the camera, tilted ±15°, 45 cm to 1 m away, anywhere on screen,
either hand, 2 mm of tracking jitter on every landmark (and the thumb bent back
to touch wherever the shape needs a touch, as a person would):

| Shape  | Recognised | Mistaken for another puppet |
| ------ | ---------- | --------------------------- |
| Rabbit | 200 / 200  | 0                           |
| Fox    | 200 / 200  | 0                           |
| Dog    | 198 / 200  | 0                           |
| Swan   | 199 / 200  | 0                           |

And with the same variation, open hands, relaxed hands, fists, pointing fingers
and a V with the thumb out never make a puppet (0 / 200 each). An open hand
held sideways is the one near miss: with the fingers nearly together it _is_
the dog shape, so the test allows up to 2 % (the seeded run sees none).

**The whole show** (`tests/show.test.ts`). The 51-second ghost show, frame by
frame at 30 fps, with 0, 1.5 mm and 3 mm of jitter: every act's puppets are on
stage for the whole of their window, and no other puppet ever appears.

## 6. What is not verified

- **A real person on a real webcam.** The real-photo tests use still photos; no
  test here has seen a live person's hand moving.
- **The fox, dog and swan on real photos.** No suitable public photos of those
  shapes could be fetched here, so they are tested on the ghost hand only. The
  ghost hand's measurements match the real photos where they overlap (straight
  and curled fingers, open hands, the V sign), which is good evidence but not
  proof.
- **Side views.** Hand shadows are often made side-on to the light. MediaPipe is
  less accurate when the palm is edge-on to the camera; the fox, dog and swan
  rules were written to work palm-on as well, and the fox falls back to facing
  the thumb's side when its snout points at the camera.
