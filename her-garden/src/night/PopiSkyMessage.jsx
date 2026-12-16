import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import '@fontsource/great-vibes/400.css'
import { tod } from './tod'
import { windUniforms } from '../shaders/wind'

// Star-particle lettering and floating heart outlines, inspired by the supplied reference.
export default function PopiSkyMessage({ text = 'I Love You Popi' }) {
  const { camera } = useThree()
  const groupRef = useRef(null)
  const materialRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    let points
    ;(async () => {
      await document.fonts.load('260px "Great Vibes"')
      if (cancelled) return

      const canvas = document.createElement('canvas')
      canvas.width = 1800
      canvas.height = 500
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.font = '260px "Great Vibes"'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#fff'
      ctx.fillText(text, 900, 250)

      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      const glyphs = []
      // Fine sampling keeps the handwritten strokes crisp rather than chunky.
      for (let y = 22; y < canvas.height - 22; y += 4) {
        for (let x = 22; x < canvas.width - 22; x += 4) {
          if (pixels[(y * canvas.width + x) * 4 + 3] > 120) glyphs.push([x, y])
        }
      }
      const stride = Math.max(1, Math.ceil(glyphs.length / 3800))
      const selected = glyphs.filter((_, i) => i % stride === 0)

      const heartSpecs = [
        [-4.25, 1.45, 0.58], [-3.95, -0.65, 0.72], [-2.1, -1.85, 0.58],
        [0.1, 2.0, 0.56], [1.45, 2.45, 0.72], [3.75, -0.65, 0.72],
        [2.25, -1.8, 0.62], [-0.15, 2.55, 0.4],
      ]
      const heartPoints = []
      for (const [cx, cy, size] of heartSpecs) {
        for (let i = 0; i < 92; i++) {
          const a = (i / 92) * Math.PI * 2
          const hx = 16 * Math.sin(a) ** 3
          const hy = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)
          heartPoints.push([cx + (hx / 17) * size, cy + (hy / 17) * size])
        }
      }

      const count = selected.length + heartPoints.length
      const start = new Float32Array(count * 3)
      const target = new Float32Array(count * 3)
      const seed = new Float32Array(count)
      const delay = new Float32Array(count)
      const kind = new Float32Array(count)
      const width = 8.5
      const scale = width / 1320

      for (let i = 0; i < selected.length; i++) {
        const [x, y] = selected[i]
        target[i * 3] = (x - 900) * scale
        target[i * 3 + 1] = -(y - 250) * scale
        target[i * 3 + 2] = 0
        start[i * 3] = (Math.random() - 0.5) * 10
        start[i * 3 + 1] = -3.0 - Math.random() * 2.2
        start[i * 3 + 2] = (Math.random() - 0.5) * 1.2
        seed[i] = Math.random() * Math.PI * 2
        // Reveal the lettering from left to right like a sparkler writing in the air.
        delay[i] = 0.04 + ((x - 180) / 1440) * 0.68
        kind[i] = 0
      }

      for (let j = 0; j < heartPoints.length; j++) {
        const i = selected.length + j
        const [x, y] = heartPoints[j]
        target[i * 3] = x
        target[i * 3 + 1] = y
        target[i * 3 + 2] = -0.08
        start[i * 3] = x + (Math.random() - 0.5) * 3.2
        start[i * 3 + 1] = -3.6 - Math.random() * 1.8
        start[i * 3 + 2] = (Math.random() - 0.5) * 0.8
        seed[i] = Math.random() * Math.PI * 2
        delay[i] = 0.12 + (j / heartPoints.length) * 0.2
        kind[i] = 1
      }

      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(start, 3))
      geometry.setAttribute('aTarget', new THREE.BufferAttribute(target, 3))
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
      geometry.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1))
      geometry.setAttribute('aKind', new THREE.BufferAttribute(kind, 1))
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: windUniforms.uTime,
          uNight: tod.uNight,
          uPx: { value: Math.min(window.devicePixelRatio || 1, 1.7) },
        },
        vertexShader: `
          uniform float uTime, uNight, uPx;
          attribute vec3 aTarget;
          attribute float aSeed, aDelay, aKind;
          varying float vAlpha;
          varying float vKind;
          varying float vTwinkle;
          void main() {
            float progress = smoothstep(0.10, 0.78, uNight);
            float gather = smoothstep(aDelay, aDelay + 0.105, progress);
            float twinkle = 0.48 + 0.52 * (0.5 + 0.5 * sin(uTime * (3.0 + aSeed * 2.1) + aSeed * 12.0));
            vec3 drift = vec3(
              sin(uTime * 0.8 + aSeed * 13.0) * 0.018,
              sin(uTime * 1.1 + aSeed * 17.0) * 0.018,
              sin(uTime * 0.7 + aSeed * 8.0) * 0.025
            );
            vec3 p = mix(position, aTarget, gather) + drift;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            float nightFade = smoothstep(0.08, 0.34, uNight);
            float arriving = 0.45 + 0.55 * gather;
            vAlpha = nightFade * arriving * (0.78 + 0.22 * twinkle);
            vKind = aKind;
            vTwinkle = twinkle;
            float baseSize = aKind > 0.5 ? 2.0 : 2.65;
            gl_PointSize = min((baseSize + twinkle * 1.8) * uPx * 10.0 / max(1.0, -mv.z), (aKind > 0.5 ? 8.0 : 10.0) * uPx);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          varying float vAlpha, vKind, vTwinkle;
          void main() {
            vec2 p = (gl_PointCoord - 0.5) * 2.0;
            float d = length(p);
            float halo = exp(-d * d * 5.0);
            float core = exp(-d * d * 42.0);
            float rays = exp(-abs(p.x) * 38.0) * exp(-abs(p.y) * 2.6)
                       + exp(-abs(p.y) * 38.0) * exp(-abs(p.x) * 2.6);
            float edge = 1.0 - smoothstep(0.88, 1.0, d);
            vec3 iceBlue = vec3(0.28, 0.62, 1.0);
            vec3 white = vec3(0.88, 0.96, 1.0);
            vec3 color = mix(iceBlue, white, vKind > 0.5 ? 0.62 : 0.78);
            float energy = vKind > 0.5 ? halo * 2.8 + core * 5.2 : halo * 3.8 + core * 8.5 + rays * 1.8;
            float alpha = vAlpha * edge * (0.78 + 0.22 * vTwinkle) * (vKind > 0.5 ? halo * 1.0 + core : min(1.0, halo * 1.45 + core + rays * 0.4));
            gl_FragColor = vec4(color * energy * (0.92 + 0.08 * vTwinkle), alpha);
          }
        `,
      })
      points = new THREE.Points(geometry, material)
      points.frustumCulled = false
      points.position.set(0, 0.45, -9)
      groupRef.current?.add(points)
      materialRef.current = material
    })()

    return () => {
      cancelled = true
      if (points) {
        points.parent?.remove(points)
        points.geometry.dispose()
        points.material.dispose()
      }
      materialRef.current = null
    }
  }, [camera, text])

  useFrame(() => {
    if (groupRef.current) {
      groupRef.current.position.copy(camera.position)
      groupRef.current.quaternion.copy(camera.quaternion)
    }
    if (materialRef.current) materialRef.current.uniforms.uTime.value = windUniforms.uTime.value
  })

  return <group ref={groupRef} />
}
