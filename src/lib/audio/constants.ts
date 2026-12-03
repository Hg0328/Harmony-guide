/**
 * 임시값 - 소유자 확인 필요 (docs/ARCHITECTURE.md Open items: 최대 업로드 크기/길이 "확인 필요").
 * 호스팅 플랜과 무관하게 브라우저 메모리 사용량을 기준으로 잡은 가정값이며, 측정 근거는 없다.
 */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** 임시값 - 소유자 확인 필요. 디코드 후 오디오 길이 상한(초). */
export const MAX_DURATION_SEC = 300;

/** 분석용 디코드 샘플레이트(Hz). 디코더가 이 값으로 리샘플한다. */
export const DECODE_SAMPLE_RATE = 22050;

/** YIN 분석 파라미터. 값은 구현 선택이며 튜닝되지 않았다. */
export const ANALYSIS = {
  /** YIN 분석용 목표 샘플레이트(Hz). 정수 배 decimation으로 근접값을 사용한다. */
  targetRate: 11025,
  /** 적분 창 길이(샘플, 분석 샘플레이트 기준). */
  windowSize: 512,
  /** 프레임 간격(샘플, 분석 샘플레이트 기준). */
  hopSize: 128,
  minFreqHz: 80,
  maxFreqHz: 1000,
  /** CMND 값이 이 값 미만이면 유성음(voiced)으로 본다. */
  voicingThreshold: 0.15,
  /** 프레임 RMS가 이 값 미만이면 무음으로 본다. */
  rmsGate: 0.01,
  /** 중앙값 스무딩 창(프레임 수, 홀수). */
  medianWindow: 5,
  /** 노트 최소 길이(초). */
  minNoteSec: 0.08,
  /**
   * 같은 음높이 노트 사이에 유성 프레임(짧게 버려진 다른 음높이 구간 등)이 있을 때,
   * 이 간격(초) 이하이면 하나의 노트로 잇는다. 비브라토·피치 흔들림 대응.
   */
  maxGapSec: 0.05,
  /**
   * 같은 음높이 노트 사이가 전부 무성(무음)일 때 잇는 최대 간격(초).
   * 분석 프레임 약 2개 분량(hopSize 128 / 11025Hz ≈ 11.6ms)으로, 피치 추적기의 순간 끊김만 메운다.
   * 이보다 긴 무음은 같은 음을 다시 부른 것으로 보고 노트를 나눈다. 값은 합성 신호 기준이며
   * 실제 녹음의 간격 분포는 확인 필요.
   */
  maxUnvoicedGapSec: 0.02,
  /**
   * 같은 음 반복 분리용 에너지 골짜기: 프레임 에너지가 주변(±energyPeakFrames) 최대값의
   * 이 비율 미만이면 그 프레임을 무성으로 본다. YIN 창(약 46ms)이 짧은 무음보다 길어
   * 피치만으로는 반복음 사이 간격이 보이지 않기 때문이다. 합성 신호 기준 값이며 확인 필요.
   */
  energyDipRatio: 0.25,
  /** 에너지 최대값을 찾는 좌우 프레임 수(약 0.23초). */
  energyPeakFrames: 20,
  /** BPM 탐색 범위. */
  bpmMin: 70,
  bpmMax: 160,
} as const;
