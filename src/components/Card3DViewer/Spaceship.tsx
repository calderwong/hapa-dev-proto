import React, { useRef, useState, useEffect, useCallback } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

interface Projectile {
    id: number;
    position: THREE.Vector3;
    velocity: THREE.Vector3;
    createdAt: number;
}

interface SpaceshipProps {
    enabled: boolean;
    invertY?: boolean;
    motionScale?: number;
    effectsEnabled?: boolean;
    projectileLimit?: number;
    reticleOpacity?: number;
    onHitCard?: (cardId: string) => void;
    cardPositions?: Map<string, [number, number, number]>;
}

export const Spaceship: React.FC<SpaceshipProps> = ({
    enabled,
    invertY = false,
    motionScale = 1,
    effectsEnabled = true,
    projectileLimit = 7,
    reticleOpacity = 0.65,
    onHitCard,
    cardPositions = new Map(),
}) => {
    const shipRef = useRef<THREE.Group>(null);
    const reticleRef = useRef<THREE.Group>(null);
    const { camera } = useThree();

    // Ship state
    const [position, setPosition] = useState(new THREE.Vector3(0, 2, 10));
    const [rotation, setRotation] = useState(new THREE.Euler(0, Math.PI, 0));
    const [velocity, setVelocity] = useState(new THREE.Vector3());
    const [projectiles, setProjectiles] = useState<Projectile[]>([]);
    const [projectileIdCounter, setProjectileIdCounter] = useState(0);

    // Input state
    const keysRef = useRef<Set<string>>(new Set());
    const mouseRef = useRef({ x: 0, y: 0 });

    const rayRef = useRef(new THREE.Ray());
    const sphereRef = useRef(new THREE.Sphere());
    const tmpVecARef = useRef(new THREE.Vector3());
    const tmpVecBRef = useRef(new THREE.Vector3());
    const tmpVecCRef = useRef(new THREE.Vector3());
    const bestHitRef = useRef(new THREE.Vector3());

    // Ship parameters
    const safeMotionScale = Math.max(0.2, Math.min(1, motionScale));
    const ACCELERATION = 0.015 * safeMotionScale;
    const MAX_SPEED = 0.5 * safeMotionScale;
    const DRAG = 0.98;
    const TURN_SPEED = 0.03 * safeMotionScale;
    const MOUSE_TURN_SPEED = 0.06 * safeMotionScale;
    const MOUSE_PITCH_SPEED = 0.05 * safeMotionScale;
    const MOUSE_DEADZONE = 0.03;
    const PROJECTILE_SPEED = 1.5 * Math.max(0.5, safeMotionScale);
    const PROJECTILE_LIFETIME = 3000; // ms
    const FIRE_COOLDOWN = 150; // ms
    const RETICLE_FALLBACK_DISTANCE = 30;
    const lastFireRef = useRef(0);

    const fireProjectile = useCallback(() => {
        if (!shipRef.current) return;

        const shipPos = shipRef.current.position.clone();
        const direction = new THREE.Vector3(0, 0, -1);
        direction.applyEuler(shipRef.current.rotation);

        const projectile: Projectile = {
            id: projectileIdCounter,
            position: shipPos.clone().add(direction.clone().multiplyScalar(0.8)),
            velocity: direction.multiplyScalar(PROJECTILE_SPEED),
            createdAt: Date.now(),
        };

        setProjectiles(prev => [...prev, projectile].slice(-Math.max(1, projectileLimit)));
        setProjectileIdCounter(prev => prev + 1);
    }, [PROJECTILE_SPEED, projectileIdCounter, projectileLimit]);

    useEffect(() => {
        if (enabled) return;
        keysRef.current.clear();
        setProjectiles([]);
    }, [enabled]);

    // Handle keyboard input
    useEffect(() => {
        if (!enabled) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            const tag = target?.tagName ? String(target.tagName).toLowerCase() : '';
            const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || !!target?.isContentEditable;
            if (isTyping) return;

            keysRef.current.add(e.code);

            // Fire on Space
            if (e.code === 'Space') {
                const now = Date.now();
                if (now - lastFireRef.current > FIRE_COOLDOWN) {
                    lastFireRef.current = now;
                    fireProjectile();
                }
            }
        };

        const handleKeyUp = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            const tag = target?.tagName ? String(target.tagName).toLowerCase() : '';
            const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || !!target?.isContentEditable;
            if (isTyping) return;

            keysRef.current.delete(e.code);
        };

        const handleMouseMove = (e: MouseEvent) => {
            mouseRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
            mouseRef.current.y = -(e.clientY / window.innerHeight) * 2 + 1;
        };

        const handleClick = (event: MouseEvent) => {
            const target = event.target as HTMLElement | null;
            if (target?.closest('button,input,textarea,select,[data-nexus-ship-ui]')) return;
            const now = Date.now();
            if (now - lastFireRef.current > FIRE_COOLDOWN) {
                lastFireRef.current = now;
                fireProjectile();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('click', handleClick);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('click', handleClick);
        };
    }, [enabled, fireProjectile]);

    // Main update loop
    useFrame(() => {
        if (!enabled || !shipRef.current) return;

        const keys = keysRef.current;
        const newVelocity = velocity.clone();
        const newRotation = rotation.clone();

        const mx = mouseRef.current.x;
        const my = mouseRef.current.y;
        const pitchSign = invertY ? 1 : -1;
        if (Math.abs(mx) > MOUSE_DEADZONE) {
            newRotation.y -= mx * MOUSE_TURN_SPEED;
        }
        if (Math.abs(my) > MOUSE_DEADZONE) {
            newRotation.x = Math.max(
                -Math.PI / 3,
                Math.min(Math.PI / 3, newRotation.x + my * MOUSE_PITCH_SPEED * pitchSign),
            );
        }

        // Rotation (A/D or Arrow keys)
        if (keys.has('KeyA') || keys.has('ArrowLeft')) {
            newRotation.y += TURN_SPEED;
        }
        if (keys.has('KeyD') || keys.has('ArrowRight')) {
            newRotation.y -= TURN_SPEED;
        }

        // Pitch (W/S for up/down tilt)
        if (keys.has('KeyW') || keys.has('ArrowUp')) {
            newRotation.x = Math.min(newRotation.x + TURN_SPEED * 0.5 * pitchSign, Math.PI / 3);
        }
        if (keys.has('KeyS') || keys.has('ArrowDown')) {
            newRotation.x = Math.max(newRotation.x - TURN_SPEED * 0.5 * pitchSign, -Math.PI / 3);
        }

        // Forward thrust (Shift)
        if (keys.has('ShiftLeft') || keys.has('ShiftRight')) {
            const forward = new THREE.Vector3(0, 0, -1);
            forward.applyEuler(newRotation);
            newVelocity.add(forward.multiplyScalar(ACCELERATION));
        }

        // Backward (Ctrl)
        if (keys.has('ControlLeft') || keys.has('ControlRight')) {
            const backward = new THREE.Vector3(0, 0, 1);
            backward.applyEuler(newRotation);
            newVelocity.add(backward.multiplyScalar(ACCELERATION * 0.5));
        }

        // Strafe up/down (Q/E)
        if (keys.has('KeyQ')) {
            newVelocity.y += ACCELERATION * 0.5;
        }
        if (keys.has('KeyE')) {
            newVelocity.y -= ACCELERATION * 0.5;
        }

        // Apply drag and clamp speed
        newVelocity.multiplyScalar(DRAG);
        if (newVelocity.length() > MAX_SPEED) {
            newVelocity.normalize().multiplyScalar(MAX_SPEED);
        }

        // Update position
        const newPosition = position.clone().add(newVelocity);

        setVelocity(newVelocity);
        setRotation(newRotation);
        setPosition(newPosition);

        // Apply to mesh
        shipRef.current.position.copy(newPosition);
        shipRef.current.rotation.copy(newRotation);

        // Update camera to follow ship (third person)
        const cameraOffset = new THREE.Vector3(0, 2, 6);
        cameraOffset.applyEuler(newRotation);
        const cameraTarget = newPosition.clone().add(cameraOffset);
        camera.position.lerp(cameraTarget, 0.1);
        camera.lookAt(newPosition);

        if (reticleRef.current) {
            const ray = rayRef.current;
            const sphere = sphereRef.current;
            const tmpHit = tmpVecARef.current;
            const tmpCenter = tmpVecBRef.current;
            const aimDir = tmpVecCRef.current;
            const bestHit = bestHitRef.current;

            aimDir.set(0, 0, -1).applyEuler(newRotation).normalize();
            ray.set(newPosition, aimDir);

            let bestDist = Infinity;
            let hasHit = false;

            cardPositions.forEach((cardPos) => {
                tmpCenter.set(cardPos[0], cardPos[1], cardPos[2]);
                sphere.center.copy(tmpCenter);
                sphere.radius = 1.5;
                const hit = ray.intersectSphere(sphere, tmpHit);
                if (!hit) return;
                const d = hit.distanceTo(newPosition);
                if (d < bestDist) {
                    bestDist = d;
                    hasHit = true;
                    bestHit.copy(hit);
                }
            });

            if (hasHit) {
                reticleRef.current.position.copy(bestHit);
            } else {
                reticleRef.current.position.copy(
                    tmpHit.copy(newPosition).add(aimDir.clone().multiplyScalar(RETICLE_FALLBACK_DISTANCE)),
                );
            }
            reticleRef.current.lookAt(camera.position);
        }

        // Update projectiles
        const now = Date.now();
        setProjectiles(prev => {
            const updated: Projectile[] = [];

            for (const proj of prev) {
                // Remove expired projectiles
                if (now - proj.createdAt > PROJECTILE_LIFETIME) continue;

                // Move projectile
                proj.position.add(proj.velocity);

                // Check collision with cards
                let hit = false;
                cardPositions.forEach((cardPos, cardId) => {
                    const cardVec = new THREE.Vector3(...cardPos);
                    const dist = proj.position.distanceTo(cardVec);
                    if (dist < 1.5) {
                        hit = true;
                        onHitCard?.(cardId);
                    }
                });

                if (!hit) {
                    updated.push(proj);
                }
            }

            return updated;
        });
    });

    if (!enabled) return null;

    return (
        <>
            {/* Spaceship */}
            <group ref={shipRef} position={[position.x, position.y, position.z]}>
                {/* Main body - sleek arrow shape */}
                <mesh rotation={[0, 0, 0]}>
                    <coneGeometry args={[0.3, 1.2, 4]} />
                    <meshStandardMaterial
                        color="#00ffff"
                        emissive="#00aaaa"
                        emissiveIntensity={0.5}
                        metalness={0.8}
                        roughness={0.2}
                    />
                </mesh>

                {/* Cockpit */}
                <mesh position={[0, 0.1, 0.1]}>
                    <sphereGeometry args={[0.15, 8, 8]} />
                    <meshStandardMaterial
                        color="#ffffff"
                        emissive="#00ffff"
                        emissiveIntensity={0.3}
                        transparent
                        opacity={0.8}
                    />
                </mesh>

                {/* Left wing */}
                <mesh position={[-0.4, 0, 0.2]} rotation={[0, 0, Math.PI / 6]}>
                    <boxGeometry args={[0.5, 0.05, 0.4]} />
                    <meshStandardMaterial
                        color="#0088ff"
                        emissive="#004488"
                        emissiveIntensity={0.3}
                        metalness={0.9}
                        roughness={0.1}
                    />
                </mesh>

                {/* Right wing */}
                <mesh position={[0.4, 0, 0.2]} rotation={[0, 0, -Math.PI / 6]}>
                    <boxGeometry args={[0.5, 0.05, 0.4]} />
                    <meshStandardMaterial
                        color="#0088ff"
                        emissive="#004488"
                        emissiveIntensity={0.3}
                        metalness={0.9}
                        roughness={0.1}
                    />
                </mesh>

                {effectsEnabled && (
                    <>
                        <mesh position={[0, 0, 0.6]}>
                            <sphereGeometry args={[0.1, 8, 8]} />
                            <meshBasicMaterial
                                color="#ff6600"
                                transparent
                                opacity={0.55}
                            />
                        </mesh>
                        <mesh position={[0, 0, 0.88]}>
                            <coneGeometry args={[0.06, 0.38, 8]} />
                            <meshBasicMaterial
                                color="#ff4400"
                                transparent
                                opacity={0.32}
                            />
                        </mesh>
                        <pointLight color="#00ffff" intensity={0.28} distance={2.4} />
                    </>
                )}
            </group>

            <group ref={reticleRef}>
                <mesh>
                    <ringGeometry args={[0.1, 0.145, 18]} />
                    <meshBasicMaterial color="#00ffff" transparent opacity={reticleOpacity} depthWrite={false} />
                </mesh>
                <mesh>
                    <circleGeometry args={[0.022, 12]} />
                    <meshBasicMaterial color="#ffffff" transparent opacity={Math.min(0.65, reticleOpacity + 0.1)} depthWrite={false} />
                </mesh>
            </group>

            {/* Projectiles */}
            {projectiles.map(proj => (
                <mesh key={proj.id} position={[proj.position.x, proj.position.y, proj.position.z]}>
                    <sphereGeometry args={[0.07, 8, 8]} />
                    <meshBasicMaterial color="#ffff00" transparent opacity={effectsEnabled ? 0.8 : 0.55} />
                    {effectsEnabled && <pointLight color="#ffff00" intensity={0.18} distance={1.6} />}
                </mesh>
            ))}
        </>
    );
};

export default Spaceship;
