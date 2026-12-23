import { Component, type ReactNode } from 'react'
import { set } from '../store'

/** Keeps one failed part, such as a download that didn't arrive, from taking the whole page down. */
export class Catch extends Component<{ lab: string; cover?: boolean; children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError = () => ({ bad: true })
  componentDidCatch(e: unknown) { console.error(e) }
  render() {
    if (!this.state.bad) return this.props.children
    const reload = () => { location.hash = `lab=${this.props.lab}`; location.reload() }
    return (
      <div className={this.props.cover ? 'splash cover' : 'card'} role="alert">
        <p>This part of the lab couldn’t be opened. The connection may have dropped, or the site was just updated.</p>
        <div className="row"><button className="btn primary" onClick={reload}>Reload</button><button className="btn" onClick={() => set({ lab: null })}>Back to the map</button></div>
      </div>
    )
  }
}
