/**
 * Artillery 自定义函数
 */

module.exports = {
  generateCellUpdate: function(context, events, done) {
    // 生成随机单元格数据
    context.vars.rowId = `row-${Math.floor(Math.random() * 100)}`;
    context.vars.fieldId = `field-${Math.floor(Math.random() * 10)}`;
    context.vars.cellValue = `Artillery-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    
    return done();
  },
  
  generateRowData: function(context, events, done) {
    // 生成新行数据
    context.vars.newRowId = `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    context.vars.cells = [
      { fieldId: 'field-0', value: `新数据-${Date.now()}` }
    ];
    
    return done();
  },
  
  logResponse: function(requestParams, response, context, events, done) {
    // 记录响应（调试用）
    if (response.statusCode !== 200 && response.statusCode !== 201) {
      console.log(`[${response.statusCode}] ${requestParams.url}: ${response.body}`);
    }
    return done();
  }
};
