package expo.modules.vgtabmuscriptor

object AudioResampler {
  init {
    System.loadLibrary("vgtab_muscriptor")
  }

  external fun nativeResample(
    input: FloatArray,
    inputRate: Int,
    targetRate: Int,
  ): FloatArray

  fun resampleToTarget(input: FloatArray, inputRate: Int, targetRate: Int): FloatArray {
    if (input.isEmpty() || inputRate == targetRate) return input
    return nativeResample(input, inputRate, targetRate)
  }
}
