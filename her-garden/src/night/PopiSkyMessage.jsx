import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import '@fontsource/great-vibes/400.css'
import { tod } from './tod'
import { windUniforms } from '../shaders/wind'

// A camera-facing stream of fireflies that rises from the garden and writes a message
// across the night sky. Parenting it to the camera keeps the message readable while exploring.
export default function PopiSkyMessage({ text = 'I Love You Popi' }) {
  const { camera } = useThree()
  const groupRef = useRef(null)
  const pointsRef = useRef(null)
  const materialRef = useRef(null)
  const directionRef = useRef(new THREE.Vector3())

  useEffect(() => {
    let cancelled = false
    let points
    ;(async () => {
      await document.fonts.load('220px "Great Vibes"')
      if (cancelled) return

      const canvas = document.createElement('canvas')
      canvas.width = 1600
      canvas.height = 440
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.font = '220px "Great Vibes"'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#fff'
      ctx.fillText(text, 800, 220)

      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      const positions = []
      // A generous but phone-friendly particle count keeps the script legible on mobile.
      for (let y = 18; y < canvas.height - 18; y += 6) {
        for (let x = 18; x < canvas.width - 18; x += 6) {
          if (pixels[(y * canvas.width + x) * 4 + 3] > 175) positions.push([x, y])
        }
      }
      const stride = Math.max(1, Math.ceil(positions.length / 2800))
      const selected = positions.filter((_, i) => i % stride === 0)
      const count = selected.length
      const start = new Float32Array(count * 3)
      const target = new Float32Array(count * 3)
      const seed = new Float32Array(count)
      const width = 5.8
      const scale = width / 1160
      for (let i = 0; i < count; i++) {
        const [x, y] = selected[i]
        target[i * 3] = (x - 800) * scale
        target[i * 3 + 1] = -(y - 220) * scale
        target[i * 3 + 2] = 0
        // Fireflies rise from a broad band below the message, like a glowing path from the garden.
        start[i * 3] = (Math.random() - 0.5) * 7.2
        start[i * 3 + 1] = -2.7 - Math.random() * 1.5
        start[i * 3 + 2] = (Math.random() - 0.5) * 0.45
        seed[i] = Math.random() * Math.PI * 2
      }

      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(start, 3))
      geometry.setAttribute('aTarget', new THREE.BufferAttribute(target, 3))
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: windUniforms.uTime,
          uNight: tod.uNight,
          uPx: { value: Math.min(window.devicePixelRatio || 1, 1.6) },
        },
        vertexShader: `
          uniform float uTime, uNight, uPx;
          attribute vec3 aTarget;
          attribute float aSeed;
          varying float vAlpha;
          void main() {
            float gather = smoothstep(0.48, 0.88, uNight);
            float twinkle = 0.58 + 0.42 * sin(uTime * (2.0 + aSeed * 1.8) + aSeed * 9.0);
            vec3 drift = vec3(
              sin(uTime * 0.8 + aSeed * 12.0) * 0.055,
              sin(uTime * 1.1 + aSeed * 17.0) * 0.045,
              sin(uTime * 0.7 + aSeed * 8.0) * 0.025
            );
            vec3 p = mix(position, aTarget, gather) + drift * (0.25 + gather);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vAlpha = smoothstep(0.12, 0.52, uNight) * (0.94 + 0.06 * twinkle);
            gl_PointSize = min((4.0 + twinkle * 3.0) * uPx * 10.0 / max(1.0, -mv.z), 14.0 * uPx);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          varying float vAlpha;
          void main() {
            vec2 p = (gl_PointCoord - 0.5) * 2.0;
            float d = length(p);
            // Broad shooting-star halo, razor-bright core, and four-point stellar flare.
            float halo = exp(-d * d * 5.5);
            float core = exp(-d * d * 58.0);
            float rays = exp(-abs(p.x) * 34.0) * exp(-abs(p.y) * 2.8)
                       + exp(-abs(p.y) * 34.0) * exp(-abs(p.x) * 2.8);
            float diagonal = exp(-abs(p.x - p.y) * 42.0) * exp(-abs(p.x + p.y) * 5.0)
                           + exp(-abs(p.x + p.y) * 42.0) * exp(-abs(p.x - p.y) * 5.0);
            float sparkle = max(0.0, 1.0 - smoothstep(0.88, 1.0, d));
            vec3 warm = vec3(1.0, 0.72, 0.38);
            vec3 whiteHot = vec3(1.0, 0.985, 0.91);
            vec3 color = mix(warm, whiteHot, clamp(core * 1.4 + rays * 0.28, 0.0, 1.0));
            float intensity = halo * 2.8 + core * 7.0 + rays * 1.7 + diagonal * 0.45;
            float alpha = vAlpha * sparkle * min(1.0, halo * 1.35 + core + rays * 0.35);
            gl_FragColor = vec4(color * intensity, alpha);
          }
        `,
      })
      points = new THREE.Points(geometry, material)
      points.frustumCulled = false
      points.position.set(0, 0.8, -8)
      groupRef.current?.add(points)
      pointsRef.current = points
      materialRef.current = material
    })()

    return () => {
      cancelled = true
      if (points) {
        points.parent?.remove(points)
        points.geometry.dispose()
        points.material.dispose()
      }
      pointsRef.current = null
      materialRef.current = null
    }
  }, [camera, text])

  useFrame(() => {
    // Keep the message in front of the camera, but inside the scene graph so Three.js renders it.
    if (groupRef.current) {
      groupRef.current.position.copy(camera.position)
      groupRef.current.quaternion.copy(camera.quaternion)
    }
    if (materialRef.current) materialRef.current.uniforms.uTime.value = windUniforms.uTime.value
  })

  return <group ref={groupRef} />
}
