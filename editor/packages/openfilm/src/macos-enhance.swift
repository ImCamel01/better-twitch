// AI enhance on a Mac (enhance.mjs): 1920x1080 BGRA frames read from one path, sharpened by the model, written to
// another in the same order. The AI chip and the graphics chip take frames from one queue. A frame that repeats the one
// before it is given that one's result.
//   openfilm-enhance <model.mlmodelc> [<in> <out> [later]]
// It says on standard error: `ready`, `both` once the two chips work together, `done <frames> <different>` as it goes, and
// `finished`. Ends with 3 when no chip can run the model. macOS prepares a model for the AI chip once, for a minute or
// more, and keeps that, but each program that asks meanwhile has it prepared again: one does it alone (no frames given),
// the others are told `later` and have the graphics chip work by itself until SIGUSR1 says that it is prepared. It ends
// with the program that started it.
import CoreML
import CoreVideo
import Foundation

let W = 1920, H = 1080, SIZE = W * H * 4
func say(_ s: String) { FileHandle.standardError.write(Data((s + "\n").utf8)) }

final class Shared: @unchecked Sendable {
  let lock = NSCondition()
  var jobs: [(Int, CVPixelBuffer)] = [], done: [Int: CVPixelBuffer] = [:], order: [Int] = []
  var ended = false, alive = 0, starting = 0
  func with<T>(_ body: () -> T) -> T { lock.lock(); defer { lock.broadcast(); lock.unlock() }; return body() }
}

func picture() -> CVPixelBuffer? {
  var b: CVPixelBuffer?
  CVPixelBufferCreate(nil, W, H, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary] as CFDictionary, &b)
  return b
}
/// A picture's rows copied out of it, or into it.
func copy(_ b: CVPixelBuffer, _ raw: UnsafeMutableRawPointer, into: Bool) {
  CVPixelBufferLockBaseAddress(b, [])
  let p = CVPixelBufferGetBaseAddress(b)!, row = CVPixelBufferGetBytesPerRow(b)
  for y in 0..<H { if into { memcpy(p + y * row, raw + y * W * 4, W * 4) } else { memcpy(raw + y * W * 4, p + y * row, W * 4) } }
  CVPixelBufferUnlockBaseAddress(b, [])
}
func sharpen(_ m: MLModel, _ b: CVPixelBuffer) throws -> CVPixelBuffer {
  try autoreleasepool {
    let out = try m.prediction(from: MLDictionaryFeatureProvider(dictionary: [m.modelDescription.inputDescriptionsByName.keys.first!: b]))
    guard let y = out.featureValue(for: m.modelDescription.outputDescriptionsByName.keys.first!)?.imageBufferValue else { throw CocoaError(.featureUnsupported) }
    return y
  }
}

@main struct Enhance {
  static func main() {
    signal(SIGPIPE, SIG_IGN)
    let a = CommandLine.arguments
    let later = a.count == 5 && a[4] == "later"
    guard a.count == 4 || a.count == 2 || later else { say("usage: openfilm-enhance <model> [<in> <out> [later]]"); exit(2) }
    signal(SIGUSR1, SIG_IGN)
    let parent = getppid()
    Thread { while getppid() == parent { sleep(1) }; _exit(7) }.start()
    #if arch(arm64)
    let chips: [MLComputeUnits] = [.cpuAndNeuralEngine, .cpuAndGPU]
    #else
    let chips: [MLComputeUnits] = [.cpuAndGPU]
    #endif
    let s = Shared()
    nonisolated(unsafe) var why = ""
    let begin: @Sendable (MLComputeUnits) -> Void = { chip in
      Thread {
        let c = MLModelConfiguration()
        c.computeUnits = chip
        var made: MLModel?
        // Two programs that load a model for the first time at the same moment can spoil it for each other.
        for again in 0..<3 where made == nil {
          if again > 0 { sleep(1) }
          do {
            let m = try MLModel(contentsOf: URL(fileURLWithPath: a[1]), configuration: c)
            guard let warm = picture() else { throw CocoaError(.featureUnsupported) }
            _ = try sharpen(m, warm)
            made = m
          } catch { s.with { why = "\(error)" } }
        }
        guard let m = made else { s.with { s.starting -= 1 }; return }
        s.with { s.starting -= 1; s.alive += 1; if chips.count > 1 && s.alive == chips.count { say("both") } }
        while true {
          s.lock.lock()
          while s.jobs.isEmpty && !s.ended { s.lock.wait() }
          if s.jobs.isEmpty { s.lock.unlock(); return }
          let (i, b) = s.jobs.removeFirst()
          s.lock.broadcast(); s.lock.unlock()
          if let y = try? sharpen(m, b) { s.with { s.done[i] = y } }
          else { // this chip gives up: the other one takes its frame
            s.with { s.jobs.insert((i, b), at: 0); s.alive -= 1 }
            return
          }
        }
      }.start()
    }
    let prepared = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .global())
    if later {
      s.starting = 1
      prepared.setEventHandler { prepared.cancel(); s.with { s.starting += 1 }; begin(.cpuAndNeuralEngine) }
      prepared.resume()
      begin(.cpuAndGPU)
    } else if a.count == 2 {
      s.starting = 1
      begin(chips[0])
    } else {
      s.starting = chips.count
      chips.forEach(begin)
    }
    if a.count == 2 {
      s.lock.lock()
      while s.starting > 0 { s.lock.wait() }
      _exit(s.alive == 1 ? 0 : 3)
    }
    // Work begins with the first chip that is ready; the other joins when it is.
    s.lock.lock()
    while s.alive == 0 && s.starting > 0 { s.lock.wait() }
    if s.alive == 0 { say("no chip can run the model: \(why.prefix(300))"); exit(3) }
    s.lock.unlock()
    say("ready")
    guard let input = fopen(a[2], "rb"), let output = fopen(a[3], "wb") else { say("cannot open the frames"); exit(2) }

    let written = DispatchSemaphore(value: 0)
    let writer = Thread {
      var i = 0, seen = -1
      let cur = UnsafeMutableRawPointer.allocate(byteCount: SIZE, alignment: 16)
      while true {
        s.lock.lock()
        while i >= s.order.count && !s.ended { s.lock.wait() }
        if i >= s.order.count { s.lock.unlock(); break }
        let o = s.order[i]
        if o != seen {
          while s.done[o] == nil {
            if s.alive == 0 && s.starting == 0 { say("the chips stopped"); exit(4) }
            s.lock.wait()
          }
          let b = s.done.removeValue(forKey: o)!
          s.lock.broadcast(); s.lock.unlock()
          copy(b, cur, into: false)
          seen = o
        } else { s.lock.unlock() }
        if fwrite(cur, 1, SIZE, output) != SIZE { say("cannot write the frames"); exit(5) }
        i += 1
        if i % 5 == 0 { say("done \(i) \(seen + 1)") }
      }
      fclose(output)
      say("done \(i) \(seen + 1)")
      written.signal()
    }
    writer.start()

    let raw = UnsafeMutablePointer<UInt8>.allocate(capacity: SIZE), last = UnsafeMutablePointer<UInt8>.allocate(capacity: SIZE)
    var u = -1
    while fread(raw, 1, SIZE, input) == SIZE {
      var new = u < 0
      if !new {
        var sum = 0, n = 0
        for k in stride(from: 1, to: SIZE, by: 28) { let d = Int(raw[k]) - Int(last[k]); sum += d * d; n += 1 }
        new = Double(sum) / Double(n) > 0.9
      }
      if new {
        memcpy(last, raw, SIZE)
        u += 1
        guard let b = picture() else { say("no room for a frame"); exit(6) }
        copy(b, raw, into: true)
        s.lock.lock()
        while s.jobs.count + s.done.count > 8 {
          if s.alive == 0 && s.starting == 0 { say("the chips stopped"); exit(4) }
          s.lock.wait()
        }
        s.jobs.append((u, b))
        s.lock.broadcast(); s.lock.unlock()
      }
      s.with { s.order.append(u) }
    }
    s.with { s.ended = true }
    written.wait()
    say("finished")
    _exit(0)
  }
}
