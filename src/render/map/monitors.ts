import * as THREE from 'three'
import type { Prop } from '../../../shared/map/furniture/furniture.ts'
import { placement } from './props/props.ts'

const onMonitor = new THREE.Matrix4().makeTranslation(0, 0.292, -0.026).multiply(new THREE.Matrix4().makeRotationY(Math.PI))

export const screenGeometry = new THREE.PlaneGeometry(0.53, 0.315)

export const screenAt = (prop: Prop) => placement(prop).multiply(onMonitor)
