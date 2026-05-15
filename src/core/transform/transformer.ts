import type { LayerInfo, TransformOperation } from '../psd/types'
import {
  renameLayer,
  deleteLayer,
  moveLayer,
  groupLayers,
} from './operations'

export class LayerTransformer {
  private layers: LayerInfo[]
  private history: { layers: LayerInfo[]; operation: TransformOperation }[] = []
  private historyIndex = -1

  constructor(initialLayers: LayerInfo[]) {
    this.layers = this.deepCloneLayers(initialLayers)
  }

  private deepCloneLayers(layers: LayerInfo[]): LayerInfo[] {
    return layers.map((layer) => ({
      ...layer,
      children: layer.children
        ? this.deepCloneLayers(layer.children)
        : undefined,
    }))
  }

  private saveToHistory(operation: TransformOperation) {
    // Remove any forward history when a new operation is performed
    this.history = this.history.slice(0, this.historyIndex + 1)

    this.history.push({
      layers: this.deepCloneLayers(this.layers),
      operation,
    })
    this.historyIndex = this.history.length - 1
  }

  getLayers(): LayerInfo[] {
    return this.layers
  }

  rename(targetPath: string, newName: string): void {
    this.saveToHistory({
      type: 'rename',
      targetPath,
      params: { newName },
    })

    this.layers = renameLayer(this.layers, targetPath, newName)
  }

  delete(targetPath: string): void {
    this.saveToHistory({
      type: 'delete',
      targetPath,
      params: {},
    })

    this.layers = deleteLayer(this.layers, targetPath)
  }

  move(sourcePath: string, targetParentPath: string): void {
    this.saveToHistory({
      type: 'move',
      targetPath: sourcePath,
      params: { targetParentPath },
    })

    this.layers = moveLayer(this.layers, sourcePath, targetParentPath)
  }

  group(layerPaths: string[], groupName: string): void {
    this.saveToHistory({
      type: 'group',
      targetPath: layerPaths.join(','),
      params: { groupName },
    })

    this.layers = groupLayers(this.layers, layerPaths, groupName)
  }

  setVisibility(targetPath: string, visible: boolean): void {
    this.saveToHistory({
      type: 'visibility',
      targetPath,
      params: { visible },
    })

    this.layers = this.updateLayerByPath(this.layers, targetPath, (layer) => ({
      ...layer,
      visible,
    }))
  }

  private updateLayerByPath(
    layers: LayerInfo[],
    path: string,
    updater: (layer: LayerInfo) => LayerInfo
  ): LayerInfo[] {
    return layers.map((layer) => {
      if (layer.path === path) {
        return updater(layer)
      }
      if (layer.children) {
        return {
          ...layer,
          children: this.updateLayerByPath(layer.children, path, updater),
        }
      }
      return layer
    })
  }

  canUndo(): boolean {
    return this.historyIndex >= 0
  }

  canRedo(): boolean {
    return this.historyIndex < this.history.length - 1
  }

  undo(): void {
    if (!this.canUndo()) return

    if (this.historyIndex === 0) {
      // Restore to initial state (which we don't store, so just revert)
      this.historyIndex = -1
      // Would need initial state stored
    } else {
      this.historyIndex--
      this.layers = this.deepCloneLayers(
        this.history[this.historyIndex].layers
      )
    }
  }

  redo(): void {
    if (!this.canRedo()) return

    this.historyIndex++
    this.layers = this.deepCloneLayers(
      this.history[this.historyIndex].layers
    )
  }

  getHistoryCount(): number {
    return this.history.length
  }

  getCurrentHistoryIndex(): number {
    return this.historyIndex
  }
}
