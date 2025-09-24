"use client";
import React from 'react';
import ReactECharts from 'echarts-for-react';

export interface ChartProps {
  option: any;
  className?: string;
  style?: React.CSSProperties;
}

export default function Chart({ option, className, style }: ChartProps) {
  return (
    <ReactECharts
      option={option}
      className={className}
      style={style}
      notMerge
      lazyUpdate
      theme={undefined}
    />
  );
}
