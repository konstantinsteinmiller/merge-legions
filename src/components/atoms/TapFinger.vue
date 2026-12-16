<script setup lang="ts">
/**
 * TapFinger — a hand that taps (owner, 2026-12-16: "very detailed, not low-effort,
 * bone animated"). Drawn in SVG as a rig: the wrist carries the hand, the index
 * finger is three phalanges, each a group turning about its own joint (knuckle →
 * middle joint → tip joint), and the thumb turns about its base. One 1.2 s cycle:
 * the finger lifts back, strikes down with the hand following through, curls a
 * little on contact (the pad flattens), and a ring spreads from the fingertip.
 *
 * The fingertip is the component's anchor: place the root so its bottom-centre
 * sits on the spot to tap (the tip is at x = 50 %, y = 100 % of the box).
 * Decorative only (aria-hidden, pointer-events none).
 */
</script>

<template lang="pug">
  div.tf(aria-hidden="true")
    svg.tf-svg(viewBox="0 0 120 190" xmlns="http://www.w3.org/2000/svg")
      defs
        linearGradient#tf-skin(x1="0" y1="0" x2="1" y2="0")
          stop(offset="0" stop-color="#f6c39c")
          stop(offset="0.45" stop-color="#ffdcbc")
          stop(offset="1" stop-color="#e9a77e")
        linearGradient#tf-skin-d(x1="0" y1="0" x2="1" y2="0")
          stop(offset="0" stop-color="#e8a57c")
          stop(offset="0.5" stop-color="#f7c9a4")
          stop(offset="1" stop-color="#d98f66")
        linearGradient#tf-nail(x1="0" y1="0" x2="0" y2="1")
          stop(offset="0" stop-color="#fff4f2")
          stop(offset="1" stop-color="#f3c4bd")
        linearGradient#tf-cuff(x1="0" y1="0" x2="0" y2="1")
          stop(offset="0" stop-color="#3b5584")
          stop(offset="0.55" stop-color="#22345a")
          stop(offset="1" stop-color="#16223d")
        linearGradient#tf-trim(x1="0" y1="0" x2="1" y2="0")
          stop(offset="0" stop-color="#8a5523")
          stop(offset="0.5" stop-color="#f0c072")
          stop(offset="1" stop-color="#8a5523")
        radialGradient#tf-shade(cx="0.5" cy="0.35" r="0.7")
          stop(offset="0.6" stop-color="#000" stop-opacity="0")
          stop(offset="1" stop-color="#5a2410" stop-opacity="0.22")

      //- contact ring at the fingertip (drawn first: under the finger)
      g.tf-ring
        ellipse(cx="60" cy="184" rx="16" ry="5.5" fill="none" stroke="#fff2c4" stroke-width="2.4")
        ellipse(cx="60" cy="184" rx="9" ry="3" fill="#ffe08a" opacity="0.55")

      g.tf-wrist
        //- sleeve: Rune Forge cloth with a bronze cuff and a rune
        path(d="M33 0 H87 L85 34 Q60 40 35 34 Z" fill="url(#tf-cuff)" stroke="#0d1527" stroke-width="2.5" stroke-linejoin="round")
        path(d="M38 6 L44 30 M82 6 L76 30" stroke="#4d6a9e" stroke-width="1.6" opacity="0.6")
        path(d="M32 30 Q60 38 88 30 L87 40 Q60 48 33 40 Z" fill="url(#tf-trim)" stroke="#3a2410" stroke-width="2.2" stroke-linejoin="round")
        path(d="M56 37 L60 33 L64 37 L60 41 Z" fill="#9fe7ff" stroke="#3a2410" stroke-width="1.2")

        //- back of the hand
        path(d="M37 40 Q34 62 40 84 Q48 98 62 98 Q80 97 86 84 Q90 64 84 40 Q60 47 37 40 Z" fill="url(#tf-skin)" stroke="#5a2e1a" stroke-width="2.5" stroke-linejoin="round")
        path(d="M37 40 Q34 62 40 84 Q48 98 62 98 Q80 97 86 84 Q90 64 84 40 Q60 47 37 40 Z" fill="url(#tf-shade)")
        //- tendons on the back of the hand
        path(d="M52 50 Q54 66 56 82 M64 50 Q66 66 67 82 M75 50 Q76 64 77 78" stroke="#d99470" stroke-width="1.3" fill="none" stroke-linecap="round" opacity="0.55")

        //- curled fingers: middle, ring, little — knuckles with their creases
        g.tf-curl
          path(d="M64 84 Q63 104 70 106 Q78 107 79 96 L79 82 Z" fill="url(#tf-skin-d)" stroke="#5a2e1a" stroke-width="2.2" stroke-linejoin="round")
          path(d="M66 97 Q71 99 77 96" stroke="#b86e48" stroke-width="1.2" fill="none" stroke-linecap="round")
          path(d="M77 80 Q77 100 83 101 Q90 101 90 91 L89 76 Z" fill="url(#tf-skin-d)" stroke="#5a2e1a" stroke-width="2.2" stroke-linejoin="round")
          path(d="M79 92 Q84 94 89 91" stroke="#b86e48" stroke-width="1.2" fill="none" stroke-linecap="round")
          path(d="M87 72 Q88 90 92 92 Q98 92 97 84 L95 68 Z" fill="url(#tf-skin-d)" stroke="#5a2e1a" stroke-width="2.1" stroke-linejoin="round")
          path(d="M89 85 Q93 87 96 84" stroke="#b86e48" stroke-width="1.1" fill="none" stroke-linecap="round")

        //- thumb (turns about its base)
        g.tf-thumb
          path(d="M40 62 Q26 70 25 86 Q25 96 33 97 Q40 97 42 88 Q44 78 48 74 Z" fill="url(#tf-skin)" stroke="#5a2e1a" stroke-width="2.4" stroke-linejoin="round")
          path(d="M27 88 Q30 94 36 93 Q39 91 38 87 Q33 86 27 88 Z" fill="url(#tf-nail)" stroke="#a7685a" stroke-width="1.2")
          path(d="M33 78 Q37 80 41 78" stroke="#c07a52" stroke-width="1.2" fill="none" stroke-linecap="round")

        //- index finger: three phalanges, each turning about its own joint
        g.tf-prox
          path(d="M49 84 Q48 104 50 124 L70 124 Q72 104 71 84 Q60 80 49 84 Z" fill="url(#tf-skin)" stroke="#5a2e1a" stroke-width="2.5" stroke-linejoin="round")
          //- knuckle highlight + creases
          ellipse(cx="60" cy="90" rx="7" ry="3" fill="#fff0de" opacity="0.6")
          path(d="M53 112 Q60 115 67 112 M54 117 Q60 119 66 117" stroke="#c07a52" stroke-width="1.2" fill="none" stroke-linecap="round")
          g.tf-mid
            path(d="M50.5 122 Q50 138 51.5 150 L68.5 150 Q70 138 69.5 122 Z" fill="url(#tf-skin)" stroke="#5a2e1a" stroke-width="2.5" stroke-linejoin="round")
            path(d="M54 141 Q60 144 66 141" stroke="#c07a52" stroke-width="1.2" fill="none" stroke-linecap="round")
            g.tf-dist
              //- the pad: a rounded tip, slightly wider than the joint
              path(d="M51.5 148 Q50 164 52 174 Q55 183 60 183 Q65 183 68 174 Q70 164 68.5 148 Z" fill="url(#tf-skin)" stroke="#5a2e1a" stroke-width="2.5" stroke-linejoin="round")
              //- nail (on the back, which faces us), lunula and shine
              path(d="M54 160 Q54 174 60 176 Q66 174 66 160 Q60 157 54 160 Z" fill="url(#tf-nail)" stroke="#a7685a" stroke-width="1.3")
              path(d="M56 162 Q60 160 64 162 Q60 164 56 162 Z" fill="#fff" opacity="0.65")
              path(d="M56.5 165 Q57 171 59 173" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.8")
</template>

<style scoped lang="sass">
// One cycle; every bone shares it, so they stay in step.
$cycle: 1.2s
.tf
  position: relative
  width: 100%
  height: 100%
  pointer-events: none
  filter: drop-shadow(0 6px 6px rgba(0, 0, 0, 0.45))
.tf-svg
  display: block
  width: 100%
  height: 100%
  overflow: visible
// Every bone turns about its joint, in the SVG's own units.
.tf-wrist, .tf-thumb, .tf-prox, .tf-mid, .tf-dist, .tf-curl, .tf-ring
  transform-box: view-box
.tf-wrist
  transform-origin: 60px 20px
  animation: tf-wrist $cycle cubic-bezier(0.45, 0, 0.3, 1) infinite
.tf-thumb
  transform-origin: 46px 66px
  animation: tf-thumb $cycle ease-in-out infinite
.tf-curl
  transform-origin: 78px 80px
  animation: tf-curl $cycle ease-in-out infinite
.tf-prox
  transform-origin: 60px 86px
  animation: tf-prox $cycle cubic-bezier(0.5, 0, 0.25, 1) infinite
.tf-mid
  transform-origin: 60px 123px
  animation: tf-mid $cycle cubic-bezier(0.5, 0, 0.25, 1) infinite
.tf-dist
  transform-origin: 60px 149px
  animation: tf-dist $cycle cubic-bezier(0.5, 0, 0.25, 1) infinite
.tf-ring
  transform-origin: 60px 184px
  animation: tf-ring $cycle ease-out infinite

// The hand hovers, lifts a touch as the finger cocks, then drives down and rebounds.
@keyframes tf-wrist
  0%
    transform: translate(0, -10px) rotate(-3deg)
  30%
    transform: translate(1px, -16px) rotate(-5deg)
  48%
    transform: translate(0, 2px) rotate(0deg)
  56%
    transform: translate(0, 0) rotate(0deg) scale(1, 0.985)
  72%
    transform: translate(0, -5px) rotate(-1deg)
  100%
    transform: translate(0, -10px) rotate(-3deg)
// Knuckle: cocks back (finger lifts), whips down past straight, settles.
@keyframes tf-prox
  0%
    transform: rotate(0deg)
  30%
    transform: rotate(-16deg)
  48%
    transform: rotate(3deg)
  58%
    transform: rotate(1deg)
  100%
    transform: rotate(0deg)
@keyframes tf-mid
  0%
    transform: rotate(0deg)
  30%
    transform: rotate(-9deg)
  48%
    transform: rotate(4deg)
  58%
    transform: rotate(6deg)
  100%
    transform: rotate(0deg)
// The tip curls on contact (the pad presses flat), trailing the others a little.
@keyframes tf-dist
  0%
    transform: rotate(0deg)
  32%
    transform: rotate(-6deg)
  50%
    transform: rotate(6deg)
  60%
    transform: rotate(9deg)
  100%
    transform: rotate(0deg)
@keyframes tf-thumb
  0%, 100%
    transform: rotate(0deg)
  30%
    transform: rotate(5deg)
  50%
    transform: rotate(-4deg)
@keyframes tf-curl
  0%, 100%
    transform: rotate(0deg)
  30%
    transform: rotate(-3deg)
  50%
    transform: rotate(2deg)
// The ring spreads from the moment the pad lands.
@keyframes tf-ring
  0%, 46%
    transform: scale(0.3)
    opacity: 0
  52%
    transform: scale(0.6)
    opacity: 1
  85%, 100%
    transform: scale(1.9)
    opacity: 0

@media (prefers-reduced-motion: reduce)
  .tf-wrist, .tf-thumb, .tf-prox, .tf-mid, .tf-dist, .tf-curl
    animation-duration: 2.4s
</style>
