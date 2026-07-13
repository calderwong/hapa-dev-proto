import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Line } from '@react-three/drei';

interface Connection {
    fromCardId: string;
    toCardId: string;
    fromPosition: [number, number, number];
    toPosition: [number, number, number];
    type: 'parent-child' | 'extraction' | 'generated' | 'card-component' | 'derived-from' | 'sibling' | 'reference';
}

interface CardConnectionsProps {
    connections: Connection[];
    qualityTier?: string;
}

const CONNECTION_COLORS: Record<string, string> = {
    'parent-child': '#22d3ee',  // Cyan
    'extraction': '#a855f7',    // Purple
    'generated': '#f59e0b',     // Amber
    'card-component': '#6b7280', // Gray - subtle for card->component
    'derived-from': '#c084fc',  // Purple
    'sibling': '#10b981',       // Green
    'reference': '#3b82f6',     // Blue
};

const EDGE_RENDER_ORDER = 5;
const CURVE_SEGMENTS = 50;
const UNIT_ENDPOINT_GEOMETRY = new THREE.SphereGeometry(1, 12, 8);
const UNIT_ARROW_GEOMETRY = new THREE.ConeGeometry(1, 1, 10);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const IDENTITY_QUATERNION = new THREE.Quaternion();
const MARKER_MATERIAL_CACHE = new Map<string, THREE.MeshBasicMaterial>();
const PARTICLE_MATERIAL_CACHE = new Map<string, THREE.PointsMaterial>();

const getCurveLift = (type: Connection['type']) => {
    if (type === 'card-component') return 0.12;
    if (type === 'sibling') return 0.16;
    if (type === 'parent-child') return 0.22;
    return 0.26;
};

type ConnectionStyle = {
    lineWidth: number;
    opacity: number;
    dashed?: boolean;
    dashScale?: number;
    particles: number;
    particleSpeed: number;
    particleSize: number;
    endpointSize: number;
    endpointOpacity: number;
    arrowSize: number;
    arrowOpacity: number;
};

type RenderConnection = {
    id: string;
    connection: Connection;
    color: string;
    style: ConnectionStyle;
    curvePoints: THREE.Vector3[];
    arrowMatrix: THREE.Matrix4 | null;
};

type MarkerBatch = {
    key: string;
    color: string;
    opacity: number;
    endpointMatrices: THREE.Matrix4[];
    arrowMatrices: THREE.Matrix4[];
};

const CONNECTION_STYLE: Record<Connection['type'], ConnectionStyle> = {
    'parent-child': {
        lineWidth: 3.5,
        opacity: 0.55,
        particles: 0,
        particleSpeed: 0,
        particleSize: 0.1,
        endpointSize: 0.09,
        endpointOpacity: 0.5,
        arrowSize: 0,
        arrowOpacity: 0,
    },
    sibling: {
        lineWidth: 2.5,
        opacity: 0.5,
        particles: 0,
        particleSpeed: 0,
        particleSize: 0.1,
        endpointSize: 0.08,
        endpointOpacity: 0.45,
        arrowSize: 0,
        arrowOpacity: 0,
    },
    'card-component': {
        lineWidth: 1.2,
        opacity: 0.35,
        particles: 0,
        particleSpeed: 0,
        particleSize: 0.09,
        endpointSize: 0.06,
        endpointOpacity: 0.35,
        arrowSize: 0,
        arrowOpacity: 0,
    },
    extraction: {
        lineWidth: 2,
        opacity: 0.55,
        dashed: true,
        dashScale: 10,
        particles: 6,
        particleSpeed: 0.36,
        particleSize: 0.11,
        endpointSize: 0.07,
        endpointOpacity: 0.45,
        arrowSize: 0.14,
        arrowOpacity: 0.6,
    },
    generated: {
        lineWidth: 2,
        opacity: 0.55,
        dashed: true,
        dashScale: 18,
        particles: 7,
        particleSpeed: 0.44,
        particleSize: 0.12,
        endpointSize: 0.07,
        endpointOpacity: 0.45,
        arrowSize: 0.16,
        arrowOpacity: 0.65,
    },
    reference: {
        lineWidth: 2,
        opacity: 0.5,
        dashed: true,
        dashScale: 14,
        particles: 5,
        particleSpeed: 0.32,
        particleSize: 0.1,
        endpointSize: 0.065,
        endpointOpacity: 0.4,
        arrowSize: 0.14,
        arrowOpacity: 0.55,
    },
    'derived-from': {
        lineWidth: 2,
        opacity: 0.5,
        dashed: true,
        dashScale: 12,
        particles: 5,
        particleSpeed: 0.34,
        particleSize: 0.1,
        endpointSize: 0.065,
        endpointOpacity: 0.4,
        arrowSize: 0.14,
        arrowOpacity: 0.55,
    },
};

const getMarkerMaterial = (color: string, opacity: number): THREE.MeshBasicMaterial => {
    const key = `${color}:${opacity.toFixed(3)}`;
    const cached = MARKER_MATERIAL_CACHE.get(key);
    if (cached) return cached;

    const material = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
    });
    material.userData.nexusSharedMaterial = true;
    MARKER_MATERIAL_CACHE.set(key, material);
    return material;
};

const getParticleMaterial = (color: string, size: number, opacity: number): THREE.PointsMaterial => {
    const key = `${color}:${size.toFixed(3)}:${opacity.toFixed(3)}`;
    const cached = PARTICLE_MATERIAL_CACHE.get(key);
    if (cached) return cached;

    const material = new THREE.PointsMaterial({
        color,
        size,
        transparent: true,
        opacity,
        sizeAttenuation: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
    });
    material.userData.nexusSharedMaterial = true;
    PARTICLE_MATERIAL_CACHE.set(key, material);
    return material;
};

const createCurvePoints = (connection: Connection): THREE.Vector3[] => {
    const { fromPosition, toPosition, type } = connection;
    const start = new THREE.Vector3(...fromPosition);
    const end = new THREE.Vector3(...toPosition);
    const mid = new THREE.Vector3()
        .addVectors(start, end)
        .multiplyScalar(0.5);

    const distance = start.distanceTo(end);
    mid.z += distance * getCurveLift(type);

    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    return curve.getPoints(CURVE_SEGMENTS);
};

const createEndpointMatrix = (position: [number, number, number], size: number): THREE.Matrix4 => {
    const matrix = new THREE.Matrix4();
    matrix.compose(
        new THREE.Vector3(...position),
        IDENTITY_QUATERNION,
        new THREE.Vector3(size, size, size)
    );
    return matrix;
};

const createArrowMatrix = (curvePoints: THREE.Vector3[], arrowSize: number): THREE.Matrix4 | null => {
    if (!arrowSize || curvePoints.length < 2) return null;
    const end = curvePoints[curvePoints.length - 1].clone();
    const prev = curvePoints[curvePoints.length - 2].clone();
    const dir = end.clone().sub(prev);
    if (dir.lengthSq() < 1e-6) return null;
    dir.normalize();

    const quat = new THREE.Quaternion();
    quat.setFromUnitVectors(Y_AXIS, dir);

    const pos = end.clone().add(dir.clone().multiplyScalar(-arrowSize * 0.35));
    const matrix = new THREE.Matrix4();
    matrix.compose(
        pos,
        quat,
        new THREE.Vector3(arrowSize * 0.45, arrowSize, arrowSize * 0.45)
    );
    return matrix;
};

const createRenderConnections = (connections: Connection[]): RenderConnection[] => (
    connections.map((connection, index) => {
        const style = CONNECTION_STYLE[connection.type] || CONNECTION_STYLE['parent-child'];
        const color = CONNECTION_COLORS[connection.type] || CONNECTION_COLORS['parent-child'];
        const curvePoints = createCurvePoints(connection);

        return {
            id: `${connection.fromCardId}-${connection.toCardId}-${connection.type}-${index}`,
            connection,
            color,
            style,
            curvePoints,
            arrowMatrix: createArrowMatrix(curvePoints, style.arrowSize),
        };
    })
);

const buildMarkerBatches = (renderConnections: RenderConnection[]): MarkerBatch[] => {
    const batches = new Map<string, MarkerBatch>();

    const getBatch = (color: string, opacity: number) => {
        const key = `${color}:${opacity.toFixed(3)}`;
        let batch = batches.get(key);
        if (!batch) {
            batch = {
                key,
                color,
                opacity,
                endpointMatrices: [],
                arrowMatrices: [],
            };
            batches.set(key, batch);
        }
        return batch;
    };

    for (const item of renderConnections) {
        const { connection, color, style, arrowMatrix } = item;

        if (style.endpointSize > 0 && style.endpointOpacity > 0) {
            const endpointBatch = getBatch(color, style.endpointOpacity);
            endpointBatch.endpointMatrices.push(createEndpointMatrix(connection.fromPosition, style.endpointSize));
            endpointBatch.endpointMatrices.push(createEndpointMatrix(connection.toPosition, style.endpointSize));
        }

        if (arrowMatrix && style.arrowOpacity > 0) {
            getBatch(color, style.arrowOpacity).arrowMatrices.push(arrowMatrix);
        }
    }

    return Array.from(batches.values());
};

export const getConnectionResourceCacheStats = () => ({
    sharedEndpointGeometries: 1,
    sharedArrowGeometries: 1,
    markerMaterials: MARKER_MATERIAL_CACHE.size,
    particleMaterials: PARTICLE_MATERIAL_CACHE.size,
});

export const CardConnections: React.FC<CardConnectionsProps> = ({ connections, qualityTier = 'high' }) => {
    const renderConnections = useMemo(() => createRenderConnections(connections), [connections]);
    const markerBatches = useMemo(() => buildMarkerBatches(renderConnections), [renderConnections]);

    return (
        <group dispose={null}>
            {renderConnections.map((conn) => (
                <ConnectionLine key={conn.id} renderConnection={conn} qualityTier={qualityTier} />
            ))}
            <ConnectionMarkerBatches batches={markerBatches} />
        </group>
    );
};

interface ConnectionLineProps {
    renderConnection: RenderConnection;
    qualityTier: string;
}

const getParticleCount = (style: ConnectionStyle, qualityTier: string): number => {
    if (qualityTier === 'low') return 0;
    if (qualityTier === 'medium') return Math.min(style.particles, 3);
    return style.particles;
};

const ConnectionLine: React.FC<ConnectionLineProps> = ({ renderConnection, qualityTier }) => {
    const { color, style, curvePoints } = renderConnection;
    const particleCount = getParticleCount(style, qualityTier);

    return (
        <group>
            <Line
                points={curvePoints}
                color={color}
                lineWidth={style.lineWidth}
                transparent
                opacity={style.opacity}
                dashed={style.dashed}
                dashScale={style.dashScale}
                depthTest={false}
                depthWrite={false}
                renderOrder={EDGE_RENDER_ORDER}
            />

            {particleCount > 0 && (
                <ConnectionParticles
                    color={color}
                    curvePoints={curvePoints}
                    particleCount={particleCount}
                    particleSpeed={style.particleSpeed}
                    particleSize={style.particleSize}
                />
            )}
        </group>
    );
};

interface ConnectionParticlesProps {
    color: string;
    curvePoints: THREE.Vector3[];
    particleCount: number;
    particleSpeed: number;
    particleSize: number;
}

const ConnectionParticles: React.FC<ConnectionParticlesProps> = ({
    color,
    curvePoints,
    particleCount,
    particleSpeed,
    particleSize,
}) => {
    const particlesRef = useRef<THREE.Points>(null);
    const particlePositions = useMemo(() => {
        const positions = new Float32Array(particleCount * 3);
        return positions;
    }, [particleCount]);
    
    // Animate particles flowing along the line
    useFrame((state) => {
        if (particlesRef.current) {
            const positions = particlesRef.current.geometry.attributes.position.array as Float32Array;
            
            for (let i = 0; i < particleCount; i++) {
                const t = ((state.clock.elapsedTime * particleSpeed + i / particleCount) % 1);
                const pointIndex = Math.floor(t * (curvePoints.length - 1));
                const point = curvePoints[pointIndex];
                
                positions[i * 3] = point.x;
                positions[i * 3 + 1] = point.y;
                positions[i * 3 + 2] = point.z;
            }
            
            particlesRef.current.geometry.attributes.position.needsUpdate = true;
        }
    });
    
    return (
        <points ref={particlesRef} renderOrder={EDGE_RENDER_ORDER} dispose={null}>
            <bufferGeometry>
                <bufferAttribute
                    attach="attributes-position"
                    args={[particlePositions, 3]}
                />
            </bufferGeometry>
            <primitive attach="material" object={getParticleMaterial(color, particleSize, 0.8)} />
        </points>
    );
};

const ConnectionMarkerBatches: React.FC<{ batches: MarkerBatch[] }> = ({ batches }) => (
    <group dispose={null}>
        {batches.map((batch) => (
            <React.Fragment key={batch.key}>
                {batch.endpointMatrices.length > 0 && (
                    <InstancedMarkerBatch
                        key={`${batch.key}:endpoints:${batch.endpointMatrices.length}`}
                        geometry={UNIT_ENDPOINT_GEOMETRY}
                        material={getMarkerMaterial(batch.color, batch.opacity)}
                        matrices={batch.endpointMatrices}
                    />
                )}
                {batch.arrowMatrices.length > 0 && (
                    <InstancedMarkerBatch
                        key={`${batch.key}:arrows:${batch.arrowMatrices.length}`}
                        geometry={UNIT_ARROW_GEOMETRY}
                        material={getMarkerMaterial(batch.color, batch.opacity)}
                        matrices={batch.arrowMatrices}
                    />
                )}
            </React.Fragment>
        ))}
    </group>
);

const InstancedMarkerBatch: React.FC<{
    geometry: THREE.BufferGeometry;
    material: THREE.MeshBasicMaterial;
    matrices: THREE.Matrix4[];
}> = ({ geometry, material, matrices }) => {
    const meshRef = useRef<THREE.InstancedMesh>(null);

    useLayoutEffect(() => {
        const mesh = meshRef.current;
        if (!mesh) return;

        matrices.forEach((matrix, index) => {
            mesh.setMatrixAt(index, matrix);
        });
        mesh.count = matrices.length;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
    }, [matrices]);

    return (
        <instancedMesh
            ref={meshRef}
            args={[geometry, material, matrices.length]}
            frustumCulled={false}
            renderOrder={EDGE_RENDER_ORDER}
            dispose={null}
        />
    );
};

export default CardConnections;
