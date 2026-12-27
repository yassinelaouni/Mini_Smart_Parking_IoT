import { StyleSheet } from "react-native";
import { colors } from "./parking-styles";
const {ink,muted,blue}=colors;
const inline={flexDirection:"row",alignItems:"center",gap:8} as const;
const border={borderWidth:1,borderColor:"#dce5f0"};
export const s=StyleSheet.create({
safe:{flex:1,backgroundColor:"#f3f6fb"},
page:{width:"100%",maxWidth:960,alignSelf:"center",paddingHorizontal:16},
row:{...inline,justifyContent:"space-between",flexWrap:"wrap"},
inline,
logo:{backgroundColor:blue,padding:6,borderRadius:11},
title:{fontWeight:"800",fontSize:24,letterSpacing:-0.7,color:ink},
note:{color:muted,fontSize:14,fontWeight:"500"},
bold:{fontWeight:"700",color:ink,fontSize:14},
secondary:{...inline,...border,borderRadius:12,paddingHorizontal:14,minHeight:44},
hero:{backgroundColor:"#142e56",borderRadius:22,paddingHorizontal:32,paddingVertical:24,overflow:"hidden"},
scene:{position:"absolute",bottom:0,right:30,...inline,alignItems:"flex-end",gap:4},
pole:{position:"absolute",left:42,bottom:0,width:7,height:101,backgroundColor:"#98b9df"},
sign:{position:"absolute",left:17,bottom:78,width:57,height:57,alignItems:"center",justifyContent:"center",borderRadius:12,backgroundColor:"#74f1c3"},
eyebrow:{fontSize:13,letterSpacing:2,fontWeight:"700",color:"#c4daf8"},
count:{fontSize:74,fontWeight:"800",color:"#76f1c4",lineHeight:90},
total:{fontSize:32,color:"#adc5e6",fontWeight:"600"},
card:{...border,padding:16,borderRadius:18,gap:14,backgroundColor:"white"},
badge:{...inline,gap:5,borderRadius:22,backgroundColor:"#edf2fa",paddingHorizontal:10,paddingVertical:6},
id:{fontSize:23,color:ink,fontWeight:"800"},
bay:{borderWidth:2,borderStyle:"dashed",borderRadius:12,height:84,justifyContent:"center",alignItems:"center"},
barrierTitle:{fontSize:19,fontWeight:"700",color:ink},
barrierHint:{color:muted},
statsRow:{...inline,flexWrap:"wrap"},
input:{...border,borderRadius:10,padding:14,color:ink},
openButton:{...inline,justifyContent:"center",borderRadius:12,padding:14,backgroundColor:blue},
openButtonText:{color:"white",fontWeight:"700"},
buttonDisabled:{opacity:0.5},
buttonPressed:{opacity:0.8},
errorBox:{backgroundColor:"#ffe9eb",padding:14,borderRadius:12}
});