// Keep ties in insertion order, matching stable Array.sort in route previews.
export class SearchQueue {
  constructor(compare) {
    this.compare=compare;
    this.heap=[];
    this.serial=0;
  }
  get length() { return this.heap.length; }
  before(a,b) { return (this.compare(a.value,b.value) || a.order-b.order)<0; }
  push(value) {
    const item={value,order:this.serial++}, heap=this.heap;
    let i=heap.length;
    while (i>0) {
      const parent=(i-1)>>1;
      if (!this.before(item,heap[parent])) break;
      heap[i]=heap[parent];
      i=parent;
    }
    heap[i]=item;
  }
  pop() {
    const heap=this.heap, root=heap[0], tail=heap.pop();
    if (heap.length) {
      let i=0;
      while (2*i+1<heap.length) {
        let child=2*i+1;
        if (child+1<heap.length && this.before(heap[child+1],heap[child])) child++;
        if (!this.before(heap[child],tail)) break;
        heap[i]=heap[child];
        i=child;
      }
      heap[i]=tail;
    }
    return root?.value;
  }
}

export function pathKeys(node) {
  const path=[];
  for (let step=node;step.previous;step=step.previous) path.push(step.key);
  return path.reverse();
}
