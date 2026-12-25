export class Heap {
  private readonly items: number[] = []
  private readonly keys: number[] = []

  get size() {
    return this.items.length
  }

  push(item: number, key: number) {
    let index = this.items.length
    this.items.push(item)
    this.keys.push(key)
    while (index > 0) {
      const up = (index - 1) >> 1
      if (this.keys[up] <= key) break
      this.items[index] = this.items[up]
      this.keys[index] = this.keys[up]
      index = up
    }
    this.items[index] = item
    this.keys[index] = key
  }

  pop() {
    const top = this.items[0]
    const item = this.items.pop()!
    const key = this.keys.pop()!
    const size = this.items.length
    if (size > 0) {
      let index = 0
      for (;;) {
        let child = index * 2 + 1
        if (child >= size) break
        if (child + 1 < size && this.keys[child + 1] < this.keys[child]) child++
        if (this.keys[child] >= key) break
        this.items[index] = this.items[child]
        this.keys[index] = this.keys[child]
        index = child
      }
      this.items[index] = item
      this.keys[index] = key
    }
    return top
  }
}
