import * as THREE from 'three';

export class FlyController {
  constructor(camera, canvas, heightAt, onLockChange = () => {}) {
    this.camera = camera;
    this.canvas = canvas;
    this.heightAt = heightAt;
    this.onLockChange = onLockChange;
    this.keys = new Set();
    this.yaw = 0;
    this.pitch = 0;
    this.speed = 22;
    this.dragging = false;
    this.enabled = true;
    this.camera.rotation.order = 'YXZ';
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.movement = new THREE.Vector3();
    this.bindEvents();
  }

  setHeightSampler(heightAt) {
    this.heightAt = heightAt;
  }

  bindEvents() {
    window.addEventListener('keydown', (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      this.keys.add(event.code);
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space'].includes(event.code)) event.preventDefault();
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());

    this.canvas.addEventListener('pointerdown', (event) => {
      if (document.pointerLockElement || event.button !== 0) return;
      this.dragging = true;
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener('pointerup', () => { this.dragging = false; });
    this.canvas.addEventListener('pointercancel', () => { this.dragging = false; });
    document.addEventListener('mousemove', (event) => {
      if (!this.enabled || (!this.dragging && document.pointerLockElement !== this.canvas)) return;
      this.rotate(event.movementX, event.movementY);
    });
    document.addEventListener('pointerlockchange', () => {
      this.onLockChange(document.pointerLockElement === this.canvas);
    });
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.speed = THREE.MathUtils.clamp(this.speed * Math.pow(1.0015, -event.deltaY), 4, 90);
    }, { passive: false });
  }

  rotate(dx, dy) {
    this.yaw -= dx * 0.0021;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0021, -Math.PI / 2 + 0.03, Math.PI / 2 - 0.03);
    this.applyRotation();
  }

  applyRotation() {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  setPose(position, target) {
    this.camera.position.fromArray(position);
    this.camera.lookAt(new THREE.Vector3().fromArray(target));
    this.yaw = this.camera.rotation.y;
    this.pitch = this.camera.rotation.x;
    this.applyRotation();
  }

  requestLock() {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
      return;
    }
    const result = this.canvas.requestPointerLock();
    if (result?.catch) result.catch(() => this.onLockChange(false));
  }

  setMovement(code, pressed) {
    if (pressed) this.keys.add(code);
    else this.keys.delete(code);
  }

  update(delta) {
    if (!this.enabled) return false;
    const before = this.camera.position.clone();
    this.camera.getWorldDirection(this.forward);
    this.right.crossVectors(this.forward, this.camera.up).normalize();
    this.movement.set(0, 0, 0);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.movement.add(this.forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.movement.sub(this.forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.movement.add(this.right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.movement.sub(this.right);
    if (this.keys.has('KeyE')) this.movement.y += 1;
    if (this.keys.has('KeyQ')) this.movement.y -= 1;
    if (this.movement.lengthSq() > 0) {
      const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 3 : 1;
      this.movement.normalize().multiplyScalar(this.speed * boost * delta);
      this.camera.position.add(this.movement);
    }
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -194, 194);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -194, 194);
    const clearance = this.heightAt(this.camera.position.x, this.camera.position.z) + 2.2;
    this.camera.position.y = Math.max(this.camera.position.y, clearance);
    this.camera.position.y = Math.min(this.camera.position.y, 180);
    return before.distanceToSquared(this.camera.position) > 0.000001;
  }
}
