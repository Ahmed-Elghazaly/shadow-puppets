# Puppets, light and shadow

How a recognised hand becomes an animal that moves with its fingers, and how
the theatre makes it look like a shadow on paper.

## The rule: the hand drives the head, physics drives the rest

Every puppet has a **head** that is measured from the hand each frame, and a
**body** that is not. The head is exact; the body follows it on springs.

- **Exact parts** come straight from the tracked joints, in screen pixels. The
  rabbit's ears are drawn _along_ your index and middle fingers, joint by
  joint, ending just past each fingertip; bend a finger and its ear folds. The
  bird has one long flight feather along each of your eight fingers. The dog's
  jaw angle is your little finger's swing; the fox's jaw opens with your
  thumb's distance from the snout fingers. Tests check this directly: the
  rabbit's ear outline passes within 0.12 palm lengths of each fingertip, and
  the bird's feathers reach every fingertip.
- **Free parts** (bodies, tails, legs) hang from the head on critically damped
  springs (`Spring`, `Spring2`), sub-stepped at 240 Hz so they behave the same
  at any frame rate. They lag a moving head and settle without wobbling, or
  with a little bounce where that suits the animal (a rabbit's body, a fox's
  tail).

## Frames

A puppet is drawn in its own coordinate frame (`Frame`): local units are palm
lengths, +x is the way the animal faces and +y is up. The frame maps that onto
the screen, where y points down. If the frame's axes come out mirrored, the
same drawing faces the other way, so one drawing serves both hands and both
directions without any special cases.

| Puppet | Origin             | Faces                                                                                         | Up                            |
| ------ | ------------------ | --------------------------------------------------------------------------------------------- | ----------------------------- |
| Rabbit | palm centre        | the thumb's side (its base: the tip lies across the palm)                                     | wrist → index/middle knuckles |
| Fox    | palm centre        | the snout fingertips, within 35° of level; the thumb's side if the snout points at the camera | knuckles → ear tips           |
| Dog    | palm centre        | wrist → fingertips                                                                            | towards the thumb             |
| Swan   | the knuckles       | knuckles → beak tip                                                                           | away from the thumb           |
| Bird   | between the thumbs | right, banking with the hands                                                                 | wrists → thumbs               |

## Each animal

- **Rabbit.** Ears are leaves along the fingers, widest a third of the way up.
  The head is an egg, fuller at the back. A crouching body sits behind and
  below on a bouncy spring; lift your hand quickly and it hops, legs
  stretching out (and, with sound on, its feet thump).
- **Fox.** Tall triangular ears point along the index and little fingers. A long
  wedge of a head, a lower jaw on a hinge under the eye, a cheek ruff. It sits,
  with a thick brush of a tail that sways, swishes when it talks and trails
  when it moves.
- **Dog.** A rounded crown dropping to a long square muzzle, out to your
  fingertips. A pricked ear that leans with your thumb. It stands; its tail
  wags faster while it barks, and it trots when you move it along.
- **Swan.** A small round head and a long two-part beak. The neck is an S that
  runs from the back of the head, through your wrist, down into a body that
  floats on a water line near the foot of the screen and glides after you,
  with ripples where it meets the water.
- **Bird.** Each palm becomes the covert feathers at a wing's root; each finger
  a long flight feather, with a shorter one fanned in between each pair (so
  four fingers make seven primaries); secondaries run back towards the body.
  The crossed thumbs are its neck and head; a five-feather tail fans out
  between your wrists and sways as it flies.

Eyes blink on their own every 2 to 6 seconds, sometimes twice.

## Becoming an animal

A hand that is not making a puppet casts its own shadow: tapered limbs along
each finger's joints, a smoothed hull for the palm and a forearm running off
the edge of the screen. When a puppet is recognised, the hand's shadow fades
out over a quarter of a second while the animal fades in over a third; its
body and tail grow out of the head as it does. Both are drawn into the shadow
mask with additive alpha, so where they overlap the shadow stays solid
instead of dimming in the middle of the change.

## Drawing a silhouette

Shapes are smooth closed curves (Catmull-Rom splines drawn as cubic Béziers)
and tapered limbs (an outline offset along a spine, with round caps). A
puppet is collected by a `Sketch` as many separate shapes, each filled on its
own: a shadow is the union of its parts, and filling them one by one gets
that right whatever way round each outline runs (one combined path would leave
light holes wherever two parts of opposite winding overlap). Eyes are holes
cut out afterwards, per puppet, so an eye only cuts its own animal.

## The theatre

- **Paper.** Painted once per screen size: a warm pool of lantern light,
  faint mottling and a few thousand paper fibres, a vignette and the dark
  wooden edge of the frame.
- **Shadow.** Each actor is drawn solid into an offscreen layer, blurred by its
  penumbra, and added into a shadow mask. The mask is tinted the brown-black
  of a lantern shadow and **multiplied** onto the paper, so the paper's grain
  shows through the shadow, as it does in a real one.
- **Penumbra.** A real shadow grows and softens together as the hand moves
  towards the light. Umbra uses the shadow's own size for both: about 0.7 px
  of blur for a small, sharp shadow, up to 7 px for a hand right at the flame.
  Where the browser lacks canvas filters (older Safari), the blur is made by
  drawing small and scaling up.
- **Lantern.** The light breathes by a few per cent, with the occasional
  gutter, and its flame sways, which moves every shadow a little, more for
  nearer hands. Dust motes drift in the beam. Calm mode (or the system's
  reduced-motion setting) turns both off.

## Voices

With sound on, puppets call out when their mouth opens: the dog woofs, the fox
yips, the swan honks, the bird chirps (with a whoosh of wings when it flaps)
and the rabbit's feet thump when it hops. Every sound is synthesised from a
short recipe (an oscillator with a pitch sweep, breath noise, one band-pass
"mouth" resonance and an envelope), panned to where the puppet is. A
`CallDetector` fires once each time the mouth rises past 55 % open and re-arms
only below 30 %, with a minimum gap, so a jaw trembling at the threshold does
not chatter. The show behind the start screen is always silent.
